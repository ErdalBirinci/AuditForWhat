import { buildApp, type AppDeps } from "./routes";

/**
 * Boot the real route table against an ephemeral port and return a fetch bound
 * to it, so tests are written against the app that ships rather than against a
 * mock of it.
 *
 * Named without `.test` so the test runner does not pick it up as a suite of
 * its own — it has nothing to assert, and a passing file with no tests is the
 * kind of thing this repository would flag in someone else's.
 */
export async function serve(deps?: AppDeps): Promise<{
  base: string;
  close: () => Promise<void>;
}> {
  const app = buildApp(deps);
  const server = await new Promise<import("node:http").Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const address = server.address();
  if (address === null || typeof address === "string")
    throw new Error("server did not bind a port");
  return {
    base: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
