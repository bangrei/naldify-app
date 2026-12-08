/**
 * Naldify function contract (MVP):
 *   export default async function handler(req) {
 *     // req: { method, url, headers, body }
 *     return { statusCode, headers, body }  // or a Fetch Response
 *   }
 */
export default async function handler(req) {
  return {
    statusCode: 200,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      ok: true,
      message: "hello from naldify",
      method: req.method,
    }),
  };
}
