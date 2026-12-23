/**
 * Runs a server action and turns a refusal into a normal error. A server function that throws a
 * Response hands it back as a value, so without this check a refusal would look like success.
 */
export async function callServer<T>(call: Promise<T>): Promise<Exclude<T, Response>> {
  let result: T | Response;
  try {
    result = await call;
  } catch (error) {
    if (!(error instanceof Response)) throw error;
    result = error;
  }
  if (result instanceof Response) throw new Error((await result.text().catch(() => "")) || "Something went wrong. Please try again.");
  return result as Exclude<T, Response>;
}
