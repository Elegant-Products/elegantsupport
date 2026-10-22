/** A file the Worker links to, imported with ?url: Vite builds it into the static assets and gives its address. */
declare module "*?url" {
  const url: string;
  export default url;
}
