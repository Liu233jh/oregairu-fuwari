// Unknown API paths must never fall back to a static HTML document.
// Pages matches concrete file-based handlers before multipath routes.
// No authentication state or request path is disclosed in this response.
export function onRequest({request}) {
  return new Response(request.method === "HEAD" ? null : JSON.stringify({error:"接口不存在",code:"NOT_FOUND"}), {
    status:404,
    headers:{
      "Content-Type":"application/json; charset=utf-8",
      "Cache-Control":"no-store",
      "X-Robots-Tag":"noindex, nofollow",
      "X-Content-Type-Options":"nosniff"
    }
  });
}
