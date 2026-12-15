export default async function teardown() {
  const response = await fetch("http://127.0.0.1:4176/cleanup", { method: "POST" });
  if (!response.ok) throw new Error("Could not clean up notification test fixtures");
}
