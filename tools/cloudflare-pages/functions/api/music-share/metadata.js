// Cloudflare Pages Function: mount at /api/music-share/metadata.
const hosts=new Set(["soundcloud.com","www.soundcloud.com","on.soundcloud.com","m.soundcloud.com","snd.sc","suno.com","www.suno.com","musiclisteningbooth.com","www.musiclisteningbooth.com","mylisteningbooth.com","www.mylisteningbooth.com"]);
function allowed(raw,base){const u=new URL(raw,base);if(u.protocol!=="https:"||u.username||u.password||u.port||!hosts.has(u.hostname))throw Error("Unsupported link");if(u.pathname.startsWith("/api/")||u.pathname.startsWith("/share"))throw Error("Choose a music page, not an API or share-tool page");u.hash="";return u;}
const json=(x,status=200)=>Response.json(x,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
async function fetchPage(start,signal){let u=start;for(let i=0;i<5;i++){const r=await fetch(u,{redirect:"manual",signal,headers:{Accept:"text/html,application/xhtml+xml"}});if([301,302,303,307,308].includes(r.status)){const loc=r.headers.get("location");await r.body?.cancel();if(!loc)throw Error("Missing redirect");u=allowed(loc,u);continue;}return {r,u};}throw Error("Too many redirects");}
export async function onRequestGet({request}){
 const raw=new URL(request.url).searchParams.get("url");if(!raw||raw.length>2048)return json({error:"Provide a music link"},400);
 let u;try{u=allowed(raw)}catch{return json({error:"Unsupported music link"},400)}
 const signal=AbortSignal.timeout(10000);
 try{
 if(["soundcloud.com","www.soundcloud.com","on.soundcloud.com","m.soundcloud.com","snd.sc"].includes(u.hostname)){
  try{const o=new URL("https://soundcloud.com/oembed");o.searchParams.set("format","json");o.searchParams.set("url",u.href);const r=await fetch(o,{signal,redirect:"error"});if(r.ok){const d=await r.json();if(d.title&&d.thumbnail_url&&new URL(d.thumbnail_url).protocol==="https:")return json({title:d.title,thumbnail_url:d.thumbnail_url,author_name:d.author_name||""});}}catch{}
 }
 const {r,u:final}=await fetchPage(u,signal);
 if(!r.ok||!(r.headers.get("content-type")||"").includes("text/html"))return json({error:"Music page unavailable"},422);
 const meta={};let pageTitle="";let bytes=0;const limit=1024*1024;
 const stream=r.body.pipeThrough(new TransformStream({transform(chunk,controller){bytes+=chunk.byteLength;if(bytes>limit)throw Error("Page too large");controller.enqueue(chunk)}}));
 const parsed=new HTMLRewriter().on("meta",{element(e){const key=(e.getAttribute("property")||e.getAttribute("name")||"").toLowerCase();const value=e.getAttribute("content");if(key&&value&&!Object.hasOwn(meta,key))meta[key]=value;}}).on("title",{text(t){pageTitle+=t.text;}}).transform(new Response(stream,{headers:{"Content-Type":"text/html"}}));
 await parsed.arrayBuffer();
 const title=(meta["og:title"]||meta["twitter:title"]||pageTitle||"").trim().slice(0,300);
 const cover=meta["og:image:secure_url"]||meta["og:image"]||meta["twitter:image"]||meta["twitter:image:src"];let image;try{image=new URL(cover,final);if(image.protocol!=="https:"||image.username||image.password||image.port)throw Error();}catch{return json({error:"Cover not available; enter public image URL manually"},422)}
 if(!title||!cover)return json({error:"Missing music metadata"},422);
 return json({title,thumbnail_url:image.href,author_name:(meta["music:musician"]||meta["author"]||"").slice(0,200)});
 }catch{return json({error:"Could not retrieve metadata; use manual entry"},502)}
}
