(function(){
 function Player(el, opts){ const self=this; let base=0, start=0, playing=false;
  const f=document.createElement('div'); f.className='mockyt'; f.style.cssText='width:100%;height:100%;background:#300;color:#fff;display:flex;align-items:center;justify-content:center'; f.textContent='MOCK YOUTUBE '+opts.videoId; el.replaceWith(f);
  self.getCurrentTime=()=>playing?base+(performance.now()-start)/1000:base;
  self.getDuration=()=>30;
  self.playVideo=()=>{ if(playing) return; start=performance.now(); playing=true; setTimeout(()=>opts.events.onStateChange&&opts.events.onStateChange({data:1}),60); };
  self.pauseVideo=()=>{ if(!playing) return; base=self.getCurrentTime(); playing=false; opts.events.onStateChange&&opts.events.onStateChange({data:2}); };
  self.seekTo=(t)=>{ base=t; start=performance.now(); };
  self.setPlaybackRate=()=>{}; self.destroy=()=>{ f.remove(); };
  setTimeout(()=>opts.events.onReady&&opts.events.onReady({target:self}),30);
 }
 window.YT={Player, PlayerState:{ENDED:0,PLAYING:1,PAUSED:2}};
 if (window.onYouTubeIframeAPIReady) window.onYouTubeIframeAPIReady();
})();
