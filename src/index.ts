import { Retries } from "durable-utils";

export type Env = {
	DB01: D1Database;
	/** Static assets (landing page + /crm/index.html). */
	ASSETS: Fetcher;
	/**
	 * Required for /crm and /api/orders (wrangler secret put CRM_PASSWORD).
	 * HTTP Basic auth, any username. Without it those routes answer 503 (fail closed).
	 */
	CRM_PASSWORD?: string;
};

// Origins that may POST leads cross-origin (the landing page itself is same-origin).
const LEAD_ORIGINS = ["https://kfz-ankauf-direkt.de", "https://www.kfz-ankauf-direkt.de"];

export default {
	async fetch(request, env, ctx): Promise<Response> {
		const url = new URL(request.url);
		const { pathname } = url;

		// Public: lead form of the landing page (CORS preflight + POST).
		const isLead = pathname === "/api/leads";
		if (isLead && request.method === "OPTIONS") {
			return withCors(new Response(null, { status: 204 }), request);
		}

		// Everything except /api/leads needs the CRM password.
		if (!isLead) {
			const denied = checkAuth(request, env);
			if (denied) return denied;

			// /crm -> /crm/ ; the page itself is a static asset, served only after auth.
			if (pathname === "/crm") {
				return Response.redirect(new URL("/crm/", url).toString(), 301);
			}
			if (pathname.startsWith("/crm/")) {
				const res = await env.ASSETS.fetch(request);
				const out = new Response(res.body, res);
				out.headers.set("X-Robots-Tag", "noindex, nofollow");
				out.headers.set("Cache-Control", "private, no-store");
				return out;
			}
		}

		// A. Create the Session.
		// When we create a D1 Session, we can continue where we left off from a previous
		// Session if we have that Session's last bookmark or use a constraint.
		const bookmark =
			request.headers.get("x-d1-bookmark") ?? "first-unconstrained";
		const session = env.DB01.withSession(bookmark);

		try {
			// Use this Session for all our Workers' routes.
			const response = await withSchemaInitialized(
				request,
				session,
				handleRequest,
			);

			// B. Return the bookmark so we can continue the Session in another request.
			response.headers.set("x-d1-bookmark", session.getBookmark() ?? "");
			response.headers.set("Cache-Control", "no-store");

			return isLead ? withCors(response, request) : response;
		} catch (e) {
			console.error({
				message: "Failed to handle request",
				error: String(e),
				errorProps: e,
				url,
				bookmark,
			});
			const res = Response.json({ error: "Internal error" }, { status: 500 });
			return isLead ? withCors(res, request) : res;
		}
	},
} satisfies ExportedHandler<Env>;

const STATUSES = ["new", "contacted", "offer", "bought", "rejected"] as const;
type Status = (typeof STATUSES)[number];

type Order = {
	orderId: string;
	customerId: string;
	quantity: number;
	name: string;
	phone: string;
	email: string;
	marke: string;
	modell: string;
	baujahr: string;
	kilometerstand: string;
	zustand: string;
	nachricht: string;
	status: Status;
	comment: string;
	created_at: string;
	updated_at: string | null;
};

// Fields that can be changed via PATCH. Column names come from this whitelist only.
const EDITABLE_FIELDS = [
	"name",
	"phone",
	"email",
	"marke",
	"modell",
	"baujahr",
	"kilometerstand",
	"zustand",
	"nachricht",
	"status",
	"comment",
] as const;

function checkAuth(request: Request, env: Env): Response | null {
	if (!env.CRM_PASSWORD) {
		return new Response("CRM_PASSWORD is not configured", { status: 503 });
	}
	const header = request.headers.get("Authorization") ?? "";
	if (header.startsWith("Basic ")) {
		try {
			const decoded = atob(header.slice(6));
			const password = decoded.slice(decoded.indexOf(":") + 1);
			if (safeEqual(password, env.CRM_PASSWORD)) return null;
		} catch {
			/* fall through */
		}
	}
	return new Response("Unauthorized", {
		status: 401,
		headers: { "WWW-Authenticate": 'Basic realm="Car CRM", charset="UTF-8"' },
	});
}

function safeEqual(a: string, b: string): boolean {
	const x = new TextEncoder().encode(a);
	const y = new TextEncoder().encode(b);
	let diff = x.length ^ y.length;
	for (let i = 0; i < Math.max(x.length, y.length); i++) {
		diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
	}
	return diff === 0;
}

function withCors(res: Response, request: Request): Response {
	const out = new Response(res.body, res);
	const origin = request.headers.get("Origin");
	if (origin && LEAD_ORIGINS.includes(origin)) {
		out.headers.set("Access-Control-Allow-Origin", origin);
		out.headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
		out.headers.set("Access-Control-Allow-Headers", "Content-Type");
		out.headers.set("Access-Control-Max-Age", "86400");
	}
	out.headers.append("Vary", "Origin");
	return out;
}

const PAGE_SIZE = 100;
const SEARCH_EXPR =
	"(COALESCE(name,'') || ' ' || COALESCE(phone,'') || ' ' || COALESCE(email,'') || ' ' || COALESCE(marke,'') || ' ' || COALESCE(modell,'') || ' ' || COALESCE(baujahr,'') || ' ' || COALESCE(zustand,'') || ' ' || COALESCE(nachricht,'') || ' ' || COALESCE(comment,''))";

let indexesReady = false;
async function ensureIndexes(session: D1DatabaseSession) {
	if (indexesReady) return;
	await session
		.prepare(
			"CREATE INDEX IF NOT EXISTS idx_orders_status_created ON Orders(status, created_at DESC)",
		)
		.run();
	indexesReady = true; // "no such table" bubbles up -> initSchema runs -> retry
}

/** One page of orders (max PAGE_SIZE) + total for the current filter + counts per status. */
async function listOrders(session: D1DatabaseSession, params: URLSearchParams) {
	await ensureIndexes(session);

	const status = params.get("status") ?? "all";
	const q = (params.get("q") ?? "").trim().slice(0, 100);
	const where: string[] = [];
	const args: unknown[] = [];

	if (status !== "all") {
		where.push("status = ?");
		args.push((STATUSES as readonly string[]).includes(status) ? status : "");
	}
	if (q) {
		// SQLite's LIKE is case-insensitive for ASCII only, so also try common casings (ä/Ä, и/И ...).
		const esc = (v: string) => v.replace(/[\\%_]/g, "\\$&");
		const lower = q.toLowerCase();
		const variants = [
			...new Set([q, lower, q.toUpperCase(), lower.charAt(0).toUpperCase() + lower.slice(1)]),
		];
		where.push(
			"(" + variants.map(() => `${SEARCH_EXPR} LIKE ? ESCAPE '\\'`).join(" OR ") + ")",
		);
		args.push(...variants.map((v) => `%${esc(v)}%`));
	}
	const whereSql = where.length ? ` WHERE ${where.join(" AND ")}` : "";

	const [countRes, groupRes] = await session.batch<Record<string, number | string>>([
		session.prepare(`SELECT COUNT(*) AS c FROM Orders${whereSql}`).bind(...args),
		session.prepare("SELECT status, COUNT(*) AS c FROM Orders GROUP BY status"),
	]);
	const total = Number(countRes.results[0]?.c ?? 0);
	const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
	const page = Math.min(Math.max(1, parseInt(params.get("page") ?? "1", 10) || 1), pages);

	const list = await session
		.prepare(
			`SELECT * FROM Orders${whereSql} ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?`,
		)
		.bind(...args, PAGE_SIZE, (page - 1) * PAGE_SIZE)
		.all();

	const counts: Record<string, number> = { all: 0 };
	for (const r of groupRes.results) {
		counts[String(r.status)] = Number(r.c);
		counts.all += Number(r.c);
	}
	return { list, total, page, pages, pageSize: PAGE_SIZE, counts };
}

/** Small answer for writes; the UI reloads its current page afterwards. */
const writeOk = (session: D1DatabaseSession, extra: object = {}) =>
	Response.json({ ok: true, ...extra, sessionBookmark: session.getBookmark() });

async function handleRequest(request: Request, session: D1DatabaseSession) {
	const url = new URL(request.url);
	const { pathname } = url;
	const tsStart = Date.now();

	// POST /api/leads — public endpoint for the landing page form.
	if (request.method === "POST" && pathname === "/api/leads") {
		return await createLead(request, session);
	}

	// GET /api/orders?status=&q=&page= — one page (max 100) of orders, filtered/searched in SQL.
	if (request.method === "GET" && pathname === "/api/orders") {
		// C. Session read query.
		return await Retries.tryWhile(async () => {
			const r = await listOrders(session, url.searchParams);
			return Response.json({
				...buildResponse(session, r.list, tsStart),
				total: r.total,
				page: r.page,
				pages: r.pages,
				pageSize: r.pageSize,
				counts: r.counts,
			});
		}, shouldRetry);
	}

	// POST /api/orders — add an order manually (phone call, walk-in, etc.).
	if (request.method === "POST" && pathname === "/api/orders") {
		const input = await request.json<Partial<Order>>();

		if (!input.marke?.trim() || !input.modell?.trim()) {
			return Response.json(
				{ error: "marke and modell are required" },
				{ status: 400 },
			);
		}

		const status = (input.status ?? "new") as Status;
		if (!STATUSES.includes(status)) {
			return Response.json({ error: "Invalid status" }, { status: 400 });
		}

		const text = (v: unknown) => String(v ?? "").trim();
		const newId = text(input.orderId) || crypto.randomUUID();

		return await Retries.tryWhile(async () => {
			// D. Session write query. D1 transparently forwards it to the primary.
			await session
				.prepare(
					`INSERT INTO Orders (
						customerId, orderId, quantity, name, phone, email,
						marke, modell, baujahr, kilometerstand, zustand, nachricht,
						status, comment
					)
					VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
					ON CONFLICT DO NOTHING`,
				)
				.bind(
					text(input.customerId) || "crm",
					newId,
					Number(input.quantity) || 1,
					text(input.name),
					text(input.phone),
					text(input.email),
					text(input.marke),
					text(input.modell),
					text(input.baujahr),
					text(input.kilometerstand),
					text(input.zustand),
					text(input.nachricht),
					status,
					text(input.comment),
				)
				.run();

			return writeOk(session, { orderId: newId });
		}, shouldRetry);
	}

	// PATCH/DELETE /api/orders/:orderId
	const match = pathname.match(/^\/api\/orders\/([^/]+)$/);
	if (match) {
		const orderId = decodeURIComponent(match[1]);

		if (request.method === "PATCH") {
			const body = await request.json<Record<string, unknown>>();
			const sets: string[] = [];
			const values: unknown[] = [];

			for (const field of EDITABLE_FIELDS) {
				if (!(field in body)) continue;
				const value = String(body[field] ?? "").trim();
				if (
					field === "status" &&
					!(STATUSES as readonly string[]).includes(value)
				) {
					return Response.json({ error: "Invalid status" }, { status: 400 });
				}
				sets.push(`${field} = ?`);
				values.push(value);
			}

			if (sets.length === 0) {
				return Response.json({ error: "Nothing to update" }, { status: 400 });
			}
			sets.push("updated_at = datetime('now')");

			return await Retries.tryWhile(async () => {
				const res = await session
					.prepare(`UPDATE Orders SET ${sets.join(", ")} WHERE orderId = ?`)
					.bind(...values, orderId)
					.run();
				if (res.meta.changes === 0) {
					return Response.json({ error: "Order not found" }, { status: 404 });
				}
				return writeOk(session);
			}, shouldRetry);
		}

		if (request.method === "DELETE") {
			return await Retries.tryWhile(async () => {
				await session
					.prepare("DELETE FROM Orders WHERE orderId = ?")
					.bind(orderId)
					.run();
				return writeOk(session);
			}, shouldRetry);
		}
	}

	return new Response("Not found", { status: 404 });
}

const LEAD_LIMITS = {
	name: 100, phone: 40, email: 200, marke: 80, modell: 80,
	baujahr: 10, kilometerstand: 15, zustand: 600, nachricht: 600,
} as const;
const MAX_LEADS_PER_HOUR = 60; // global brake against form spam

async function createLead(request: Request, session: D1DatabaseSession) {
	let body: Record<string, unknown>;
	try {
		body = await request.json<Record<string, unknown>>();
	} catch {
		return Response.json({ error: "Invalid JSON" }, { status: 400 });
	}
	if (!body || typeof body !== "object") {
		return Response.json({ error: "Invalid body" }, { status: 400 });
	}
	// Honeypot: bots fill the hidden "website" field; pretend success.
	if (String(body.website ?? "").trim()) return Response.json({ ok: true });

	const f = {} as Record<keyof typeof LEAD_LIMITS, string>;
	for (const [key, max] of Object.entries(LEAD_LIMITS)) {
		f[key as keyof typeof LEAD_LIMITS] = String(body[key] ?? "").trim().slice(0, max);
	}
	if (!f.name || !f.marke || !f.modell || !f.phone) {
		return Response.json({ error: "name, phone, marke and modell are required" }, { status: 400 });
	}
	if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) {
		return Response.json({ error: "Invalid email" }, { status: 400 });
	}

	return await Retries.tryWhile(async () => {
		const recent = await session
			.prepare(
				"SELECT COUNT(*) AS c FROM Orders WHERE customerId = 'landing' AND created_at > datetime('now', '-1 hour')",
			)
			.first<{ c: number }>();
		if ((recent?.c ?? 0) >= MAX_LEADS_PER_HOUR) {
			return Response.json({ error: "Too many requests" }, { status: 429 });
		}
		await session
			.prepare(
				`INSERT INTO Orders (
					customerId, orderId, quantity, name, phone, email,
					marke, modell, baujahr, kilometerstand, zustand, nachricht, status, comment
				) VALUES ('landing', ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', '')`,
			)
			.bind(
				crypto.randomUUID(), f.name, f.phone, f.email, f.marke, f.modell,
				f.baujahr, f.kilometerstand, f.zustand, f.nachricht,
			)
			.run();
		return Response.json({ ok: true }, { status: 201 });
	}, shouldRetry);
}

function buildResponse(
	session: D1DatabaseSession,
	res: D1Result,
	tsStart: number,
) {
	return {
		d1Latency: Date.now() - tsStart,

		results: res.results,
		servedByRegion: res.meta.served_by_region ?? "",
		servedByPrimary: res.meta.served_by_primary ?? "",

		// Add the session bookmark inside the response body too.
		sessionBookmark: session.getBookmark(),
	};
}

function shouldRetry(err: unknown, nextAttempt: number) {
	const errMsg = String(err);
	const isRetryableError =
		errMsg.includes("Network connection lost") ||
		errMsg.includes("storage caused object to be reset") ||
		errMsg.includes("reset because its code was updated");
	if (nextAttempt <= 5 && isRetryableError) {
		return true;
	}
	return false;
}

/**
 * Creates the table on first use and upgrades an older table (from the demo
 * version) with the CRM columns, so no separate migration step is needed.
 */
async function withSchemaInitialized(
	request: Request,
	session: D1DatabaseSession,
	handler: (request: Request, session: D1DatabaseSession) => Promise<Response>,
) {
	// We use clones of the body since if we parse it once, and then retry with the
	// same request, it will fail due to the body stream already being consumed.
	try {
		return await handler(request.clone(), session);
	} catch (e) {
		const msg = String(e);
		if (
			msg.includes("no such table: Orders") ||
			msg.includes("no such column")
		) {
			await initSchema(session);
			return await handler(request.clone(), session);
		}
		throw e;
	}
}

async function initSchema(session: D1DatabaseSession) {
	await session
		.prepare(
			`CREATE TABLE IF NOT EXISTS Orders(
			customerId TEXT NOT NULL,
			orderId TEXT NOT NULL,
			quantity INTEGER NOT NULL,
			name           TEXT DEFAULT '',
			phone          TEXT DEFAULT '',
			email          TEXT DEFAULT '',
			marke          TEXT DEFAULT '',
			modell         TEXT DEFAULT '',
			baujahr        TEXT DEFAULT '',
			kilometerstand TEXT DEFAULT '',
			zustand        TEXT DEFAULT '',
			nachricht      TEXT DEFAULT '',
			status         TEXT NOT NULL DEFAULT 'new',
			comment        TEXT DEFAULT '',
			created_at     TEXT NOT NULL DEFAULT (datetime('now')),
			updated_at     TEXT DEFAULT NULL,
			PRIMARY KEY (customerId, orderId)
		)`,
		)
		.run();

	await session
		.prepare(
			"CREATE INDEX IF NOT EXISTS idx_orders_status_created ON Orders(status, created_at DESC)",
		)
		.run();

	// Upgrade a table created by the older demo version.
	const migrations = [
		"ALTER TABLE Orders ADD COLUMN status TEXT NOT NULL DEFAULT 'new'",
		"ALTER TABLE Orders ADD COLUMN comment TEXT DEFAULT ''",
		"ALTER TABLE Orders ADD COLUMN updated_at TEXT DEFAULT NULL",
	];
	for (const sql of migrations) {
		try {
			await session.prepare(sql).run();
		} catch (e) {
			if (!String(e).includes("duplicate column name")) throw e;
		}
	}
}
