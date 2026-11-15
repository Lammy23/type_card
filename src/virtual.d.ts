/** The app's version, from package.json. Set by vite.config.ts. */
declare const __APP_VERSION__: string

/** The command-line tool bundled into one file of JavaScript, as text. Built by tools/bundle-cli.ts. */
declare module 'virtual:typecard-cli' {
  const code: string
  export default code
}
