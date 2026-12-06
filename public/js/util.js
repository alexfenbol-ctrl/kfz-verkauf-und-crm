export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const guard = fn => { try { return fn(); } catch { return null; } };
export const store = {
  get: k => guard(() => localStorage.getItem(k)),
  set: (k, v) => guard(() => localStorage.setItem(k, v)),
  sget: k => guard(() => sessionStorage.getItem(k)),
  sset: (k, v) => guard(() => sessionStorage.setItem(k, v))
};
