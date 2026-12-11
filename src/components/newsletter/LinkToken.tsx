/**
 * Takes the link's token out of the address bar as the page is being read, before anything that
 * measures visits can see it (docs/newsletter N7), and keeps it for this tab: a reload finds it
 * again. Rendered by the server, so it runs while the HTML arrives, ahead of every other script.
 */
const SCRIPT = `(function(){
var key='newsletter:'+location.pathname,kept=null;
if(location.search.indexOf('token=')>-1){
try{sessionStorage.setItem(key,location.search)}catch(e){}
history.replaceState(null,'',location.pathname);
}else{
try{kept=sessionStorage.getItem(key)}catch(e){}
if(kept)location.replace(location.pathname+kept);
}
})()`

export const LinkToken = () => <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
