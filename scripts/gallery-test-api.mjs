// Local-only prefix adapter for the isolated PostgREST test container.
import http from "node:http";
const gateway = process.argv.includes("--gateway");
const port = gateway ? Number(new URL(process.env.SUPABASE_TEST_URL).port) : 55321;
if (gateway && ![54321, 56321, 57321].includes(port)) throw Error("Unexpected local gateway port");
http.createServer((req, res) => {
  const path = gateway ? req.url : (req.url ?? "/").replace(/^\/rest\/v1/, "");
  const upstream = http.request({
    hostname: "127.0.0.1", port, path,
    method: req.method, headers: req.headers,
  }, (response) => {
    res.writeHead(response.statusCode ?? 502, response.headers);
    response.pipe(res);
  });
  upstream.on("error", (error) => {
    console.error("[gallery test API] Local PostgREST unavailable", error.message);
    if (!res.headersSent) res.writeHead(502);
    res.end("Local gallery test API unavailable");
  });
  req.pipe(upstream);
}).listen(55320, "127.0.0.1", () => {
  console.log("Isolated gallery test API listening on 127.0.0.1:55320");
});
