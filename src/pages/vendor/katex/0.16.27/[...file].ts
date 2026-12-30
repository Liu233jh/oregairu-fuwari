import type { APIRoute, GetStaticPaths } from "astro";
import { createRequire } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";

export const prerender = true;
const require = createRequire(import.meta.url);
const cssPath = require.resolve("katex/dist/katex.min.css");
const packagePath = require.resolve("katex/package.json");
const root = dirname(cssPath);
const version = JSON.parse(readFileSync(packagePath, "utf8")).version;
if (version !== "0.16.27") throw new Error("Update the versioned KaTeX asset route with the package.");

export const getStaticPaths: GetStaticPaths = () => [
 {params:{file:"katex.min.css"},props:{path:cssPath,type:"text/css; charset=utf-8"}},
 {params:{file:"LICENSE"},props:{path:join(dirname(packagePath),"LICENSE"),type:"text/plain; charset=utf-8"}},
 ...readdirSync(join(root,"fonts")).filter(name=>/\.(woff2?|ttf)$/.test(name)).map(name=>({
  params:{file:"fonts/"+name},
  props:{path:join(root,"fonts",name),type:name.endsWith(".woff2")?"font/woff2":name.endsWith(".woff")?"font/woff":"font/ttf"}
 }))
];

export const GET: APIRoute = ({props}) => {
 return new Response(new Uint8Array(readFileSync(props.path)), {headers:{"Content-Type":props.type}});
};
