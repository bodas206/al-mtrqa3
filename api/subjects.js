// Exact route for /api/subjects. The catch-all in ./subjects/[...path].js only
// matches paths with at least one segment, so this one-line entrypoint (the
// 12th and last allowed function on the Hobby plan) forwards to the same router.
export { default } from "./subjects/[...path].js";
