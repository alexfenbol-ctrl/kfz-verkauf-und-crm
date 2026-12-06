# KFZ Ankauf Direkt – Landing + CRM (Cloudflare Worker + D1)

- `/`            Landing (statisch aus `public/`)
- `/crm`         Car CRM (Basic-Auth, Passwort = Secret `CRM_PASSWORD`)
- `POST /api/leads`   öffentlich, nimmt Anfragen vom Formular entgegen (Status `new`, customerId `landing`)
- `/api/orders*`      CRM-API (Basic-Auth)

## Deploy
    // Set in wrangler.jsonc your "database_id" from cloudflare D1
    npm install
    npx wrangler secret put CRM_PASSWORD     # ohne Secret antwortet /crm mit 503
    npm run deploy
Die Tabelle `Orders` wird beim ersten Request automatisch angelegt.
Danach in der Cloudflare-Konsole die Domain kfz-ankauf-direkt.de auf diesen Worker legen.


## CRM: Seiten
`GET /api/orders?page=1&status=new&q=suche` liefert max. 100 Anfragen pro Seite (+ `total`, `pages`, `counts`).
Filter und Suche laufen in SQL; Änderungen (PATCH/DELETE/POST) geben nur `{ok:true}` zurück.
