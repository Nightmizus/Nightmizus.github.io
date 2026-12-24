export type InlinePortraitBridge = {
  inlineSrc: string;
  img: HTMLImageElement | null;
  ready: boolean;
  staticPainted: boolean;
  hydrated: boolean;
  cleanup: (() => void) | null;
};

declare global {
  interface Window {
    __mizuPortrait?: InlinePortraitBridge;
  }
}

/**
 * Generates a self-contained inline <script> embedded directly in index.html.
 *
 * 1. Begins decoding the precomputed 128x128 grayscale+alpha PNG immediately on
 *    HTML parse with zero image network requests.
 * 2. If the browser reports a slow connection / Save-Data / reduced motion, or
 *    if React hydration takes longer than 400ms (slow/flaky network or failed JS
 *    chunks), paints the exact static dot-matrix portrait directly onto
 *    #avatar-dots so the portrait never fails to appear.
 * 3. Hands off cleanly to DotBackground once hydrated without duplicating the
 *    base64 payload in client JS bundles or causing React hydration mismatches.
 */
export function buildPortraitInlineScript(inlineSrc?: string | null): string | null {
  if (!inlineSrc) return null;
  const serialized = JSON.stringify(inlineSrc).replace(/</g, "\\u003c");
  return `(function(){var D=${serialized};if(!D)return;var S=window.__mizuPortrait={inlineSrc:D,img:null,ready:false,staticPainted:false,hydrated:false,cleanup:null};var img=new Image();S.img=img;var timer=0,px=null,ps=0,offs=[];var cleanup=function(){if(timer){clearTimeout(timer);timer=0;}while(offs.length){try{offs.pop()();}catch(e){}}S.cleanup=null;};S.cleanup=cleanup;var ensurePixels=function(){if(px||!img.naturalWidth)return Boolean(px);ps=img.naturalWidth;var o=document.createElement("canvas");o.width=o.height=ps;var oc=o.getContext("2d",{willReadFrequently:true});if(!oc)return false;oc.drawImage(img,0,0,ps,ps);px=oc.getImageData(0,0,ps,ps).data;return true;};var paint=function(){if(S.hydrated||!S.ready)return;var c=document.getElementById("avatar-dots");if(!c)return;var ctx=c.getContext("2d",{alpha:true});if(!ctx||!ensurePixels())return;var w=window.innerWidth,h=window.innerHeight;if(!w||!h)return;var dpr=Math.min(window.devicePixelRatio||1,2);c.width=Math.round(w*dpr);c.height=Math.round(h*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);var fade=Math.max(0,1-window.scrollY/(h*0.7));if(fade<=0){S.staticPainted=true;return;}var mob=w<=600;var sz=mob?Math.min(w*0.88,h*0.6,560):Math.min(w*0.36,h*0.64,560);var bx=mob?(w-sz)/2:w*0.72-sz/2;var by=mob?h*0.35-sz/2:(h-sz)/2;var dark=Boolean(window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches);ctx.fillStyle=dark?"#f5f5f5":"#1f1f1f";var SP=3.2,R=1.1,s=ps;var sample=function(u,v,ch){var fx=Math.max(0,Math.min(s-1,u*s-0.5)),fy=Math.max(0,Math.min(s-1,v*s-0.5));var x0=Math.floor(fx),y0=Math.floor(fy),x1=Math.min(s-1,x0+1),y1=Math.min(s-1,y0+1);var tx=fx-x0,ty=fy-y0;var t=px[(y0*s+x0)*4+ch]*(1-tx)+px[(y0*s+x1)*4+ch]*tx;var b=px[(y1*s+x0)*4+ch]*(1-tx)+px[(y1*s+x1)*4+ch]*tx;return(t*(1-ty)+b*ty)/255;};for(var y=SP/2;y<sz;y+=SP){for(var x=SP/2;x<sz;x+=SP){var u=x/sz,v=y/sz,cov=sample(u,v,3);if(cov<0.5)continue;var lum=sample(u,v,0);var a=(dark?cov*Math.pow(lum,1.5):cov*Math.pow(1-lum,0.7))*fade;if(a<=0.004)continue;ctx.globalAlpha=a;ctx.beginPath();ctx.arc(bx+x,by+y,R,0,Math.PI*2);ctx.fill();}}ctx.globalAlpha=1;S.staticPainted=true;};var activate=function(){if(S.hydrated)return;paint();if(!offs.length){var on=function(){paint();};window.addEventListener("resize",on);window.addEventListener("scroll",on,{passive:true});offs.push(function(){window.removeEventListener("resize",on);window.removeEventListener("scroll",on);});if(window.matchMedia){var mq=window.matchMedia("(prefers-color-scheme: dark)");if(mq.addEventListener){mq.addEventListener("change",on);offs.push(function(){mq.removeEventListener("change",on);});}}}};img.onload=function(){S.ready=true;if(S.hydrated)return;var conn=navigator.connection||navigator.mozConnection||navigator.webkitConnection;var slow=Boolean(conn&&(conn.saveData||/(?:^|-)2g$/i.test(conn.effectiveType||"")));var red=Boolean(window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches);if(slow||red){activate();}else{timer=setTimeout(activate,400);}};img.src=D;})();`;
}
