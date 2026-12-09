function g(r,e){return r.replace(/\bimg\/([a-z0-9]+\.(?:jpg|png))/g,(t,i)=>e[i]||t).replace("__GUIDE_IMG__",()=>JSON.stringify(e))}export{g as t};
