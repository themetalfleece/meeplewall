/** A CSS module's class names, which Next and Vitest both hand back as an object of strings. */
declare module "*.module.css" {
  const classes: Readonly<Record<string, string>>;
  export default classes;
}
