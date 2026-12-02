/** 對外網址。OAuth 的回呼網址必須和 Google 上登記的完全一致，所以優先用 APP_ORIGIN。 */
export function appOrigin(req: Request): string {
  return (process.env.APP_ORIGIN ?? new URL(req.url).origin).replace(/\/$/, "");
}
