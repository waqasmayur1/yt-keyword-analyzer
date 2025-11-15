/* yt-keyword-analyzer.js
   Upload this file to a public GitHub repo and serve via jsDelivr / raw.githack.
   This is the complete client-side logic for the Blogger widget.
*/

(function(){
  // --- CONFIG / helper ---
  const YT_SEARCH_URL = 'https://www.googleapis.com/youtube/v3/search';
  const YT_VIDEOS_URL = 'https://www.googleapis.com/youtube/v3/videos';
  const YT_CHANNELS_URL = 'https://www.googleapis.com/youtube/v3/channels';

  const $ = (sel, ctx=document) => ctx.querySelector(sel);

  // Wait for DOM to be ready (for safety)
  function onReady(fn){ if(document.readyState !== 'loading') fn(); else document.addEventListener('DOMContentLoaded', fn); }

  onReady(()=>{

    // Elements inside the minimal HTML container (see HTML snippet)
    const container = document.getElementById('yt-keyword-analyzer');
    if(!container) return console.warn('yt-keyword-analyzer container not found');

    const el = {
      analyzeBtn: $('#analyzeBtn', container),
      keyword: $('#keyword', container),
      apiKeyInput: $('#apiKey', container),
      results: $('#results', container),
      status: $('#status', container),
      difficultyBig: $('#difficultyBig', container),
      titleSuggestions: $('#titleSuggestions', container),
      trendChart: $('#trendChart', container),
      copyBtn: $('#copyBtn', container),
      exportBtn: $('#exportBtn', container),
      copyTitles: $('#copyTitles', container),
      historyList: $('#historyList', container)
    };

    let trendChartInstance = null;

    function setStatus(txt, loading=false){
      if(!el.status) return;
      el.status.innerHTML = loading ? `<span class="loader"></span> ${txt}` : txt;
    }

    function resetUI(){
      if(el.results) el.results.innerHTML = '';
      if(el.difficultyBig) el.difficultyBig.textContent = '—';
      if(el.titleSuggestions) el.titleSuggestions.innerHTML = '';
      if(trendChartInstance){ try{ trendChartInstance.destroy(); }catch(e){} trendChartInstance = null; }
    }

    async function searchTopVideos(apiKey, keyword, maxResults=10){
      const q = encodeURIComponent(keyword);
      const url = `${YT_SEARCH_URL}?part=snippet&type=video&maxResults=${maxResults}&q=${q}&key=${apiKey}`;
      const res = await fetch(url);
      if(!res.ok){
        const text = await res.text();
        throw new Error(`YouTube search failed: ${res.status} ${res.statusText} ${text}`);
      }
      const data = await res.json();
      return data.items || [];
    }

    async function fetchVideoDetails(apiKey, videoIds){
      if(!videoIds || videoIds.length===0) return [];
      const idstr = videoIds.join(',');
      const url = `${YT_VIDEOS_URL}?part=snippet,statistics,contentDetails&id=${idstr}&key=${apiKey}`;
      const res = await fetch(url);
      if(!res.ok) throw new Error('YouTube videos.list failed: ' + res.statusText);
      const data = await res.json();
      return data.items || [];
    }

    async function fetchChannelDetails(apiKey, channelIds){
      if(!channelIds || channelIds.length===0) return [];
      const idstr = channelIds.join(',');
      const url = `${YT_CHANNELS_URL}?part=statistics,snippet&id=${idstr}&key=${apiKey}`;
      const res = await fetch(url);
      if(!res.ok) return [];
      const data = await res.json();
      return data.items || [];
    }

    function formatNumber(n){ if(!n) return '0'; return Number(n).toLocaleString(); }

    function computeDifficultyFromVideos(videos){
      const now = Date.now();
      let viewVals = [], engagementVals = [], recencyVals = [], subsVals = [];
      for(const v of videos){
        const stats = v.statistics || {}; const snippet = v.snippet || {};
        const view = Number(stats.viewCount || 0);
        const like = Number(stats.likeCount || 0);
        const comment = Number(stats.commentCount || 0);
        const eng = view>0 ? ((like + comment) / view) : 0;
        const published = snippet.publishedAt ? new Date(snippet.publishedAt).getTime() : now;
        const daysOld = Math.max(1, (now - published)/(1000*60*60*24));
        const recencyScore = 1/Math.log2(daysOld + 1);
        viewVals.push(view); engagementVals.push(eng); recencyVals.push(recencyScore); subsVals.push(Number(v._channelSubs || 0));
      }
      function normalize(arr){ const mx = Math.max(...arr,1); return arr.map(x=> (x/mx)*100); }
      const nViews = normalize(viewVals); const nEng = normalize(engagementVals); const nRec = normalize(recencyVals); const nSubs = normalize(subsVals);
      const weights = {views:0.45, subs:0.25, engagement:0.2, recency:0.1};
      let scores = [];
      for(let i=0;i<nViews.length;i++){ const s = nViews[i]*weights.views + nSubs[i]*weights.subs + nEng[i]*weights.engagement + nRec[i]*weights.recency; scores.push(s); }
      const avg = scores.reduce((a,b)=>a+b,0)/scores.length || 0; return Math.min(100, Math.round(avg));
    }

    function renderVideoItem(v){
      const thumb = (v.snippet && (v.snippet.thumbnails && (v.snippet.thumbnails.medium || v.snippet.thumbnails.default))) ? ((v.snippet.thumbnails.medium && v.snippet.thumbnails.medium.url) || v.snippet.thumbnails.default.url) : '';
      const title = (v.snippet && v.snippet.title) ? v.snippet.title : 'Untitled';
      const channelTitle = (v.snippet && v.snippet.channelTitle) ? v.snippet.channelTitle : '';
      const view = formatNumber(v.statistics?.viewCount);
      const likes = formatNumber(v.statistics?.likeCount);
      const comments = formatNumber(v.statistics?.commentCount);
      const published = v.snippet?.publishedAt ? new Date(v.snippet.publishedAt).toLocaleDateString() : '';
      const a = document.createElement('a'); a.href = `https://youtu.be/${v.id}`; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.className = 'video-item';
      a.innerHTML = `<img loading="lazy" class="video-thumb" src="${thumb}" alt="thumb"><div class="meta"><h4>${escapeHtml(title)}</h4><div class="stat">${escapeHtml(channelTitle)} • ${published}</div><div class="stat">Views: ${view} • Likes: ${likes} • Comments: ${comments}</div></div>`;
      return a;
    }

    function escapeHtml(str){
      return String(str||'').replace(/[&<>"]/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; });
    }

    function suggestTitles(keyword){ const base = String(keyword||'').trim(); return [`How to ${base} (Step-by-step)`,`I Tried ${base} — Here’s What Happened`,`${base}: 5 Tips You Need to Know`,`Beginner's Guide: ${base}` , `The Truth About ${base}`]; }

    function renderSuggestions(list){
      if(!el.titleSuggestions) return;
      el.titleSuggestions.innerHTML = '';
      list.forEach(t=>{ const d = document.createElement('div'); d.className = 'small'; d.style.marginBottom = '6px'; d.textContent = t; el.titleSuggestions.appendChild(d); });
    }

    function renderTrendChart(labels, data){
      if(!el.trendChart) return;
      if(trendChartInstance){ try{ trendChartInstance.destroy(); }catch(e){} trendChartInstance = null; }
      try{
        trendChartInstance = new Chart(el.trendChart.getContext('2d'),{ type: 'line', data: {labels, datasets:[{label:'Relative interest',data}]}, options: {plugins:{legend:{display:false}},scales:{y:{beginAtZero:true}}} });
      }catch(e){
        console.warn('Chart render failed', e);
      }
    }

    async function analyzeKeyword(){
      resetUI();
      const keyword = (el.keyword && el.keyword.value) ? el.keyword.value.trim() : '';
      const apiKey = (el.apiKeyInput && el.apiKeyInput.value) ? el.apiKeyInput.value.trim() : (localStorage.getItem('yt_api_key')||'');
      if(!keyword){ setStatus('Please enter a keyword'); return; }
      if(!apiKey){ setStatus('API key missing — owner must paste it in Settings'); return; }

      try{
        setStatus('Searching top videos...', true);
        const searchItems = await searchTopVideos(apiKey, keyword, 10);
        const videoIds = searchItems.map(it => (it.id && (it.id.videoId||it.id)) ).filter(Boolean);
        setStatus('Fetching video details...', true);
        const details = await fetchVideoDetails(apiKey, videoIds);

        const channelIds = [...new Set(details.map(d=>d.snippet?.channelId).filter(Boolean))];
        setStatus('Fetching channel details...', true);
        const channels = await fetchChannelDetails(apiKey, channelIds);
        const channelMap = {}; channels.forEach(c=> channelMap[c.id] = c.statistics?.subscriberCount || 0);
        details.forEach(d => { d._channelSubs = channelMap[d.snippet?.channelId] || 0; d.id = d.id || (d.id && d.id.videoId) || ''; });

        if(el.results) el.results.innerHTML = '';
        for(const v of details){ el.results.appendChild(renderVideoItem(v)); }

        setStatus('Computing difficulty...', true);
        const difficulty = computeDifficultyFromVideos(details);
        if(el.difficultyBig) el.difficultyBig.textContent = difficulty;

        renderSuggestions(suggestTitles(keyword));

        // mock trend chart (placeholder)
        const mockLabels = ['12 mo ago','9 mo','6 mo','3 mo','Now'];
        const avgViews = details.map(d=>Number(d.statistics?.viewCount||0));
        const maxV = Math.max(...avgViews,1);
        const mockData = [ Math.round(maxV/5000), Math.round(maxV/4000), Math.round(maxV/3000), Math.round(maxV/2000), Math.round(maxV/1000) ];
        renderTrendChart(mockLabels, mockData);

        setStatus('Done.');
        window._lastResults = details;
        saveSearchHistory(keyword);

      }catch(err){
        console.error(err);
        setStatus('Error: ' + (err.message||err));
      }
    }

    // EVENTS
    if(el.analyzeBtn) el.analyzeBtn.addEventListener('click', analyzeKeyword);
    if(el.keyword) el.keyword.addEventListener('keydown', (e)=>{ if(e.key==='Enter') analyzeKeyword(); });

    // localStorage helpers
    (function(){
      const storedKey = localStorage.getItem('yt_api_key');
      if(storedKey && el.apiKeyInput) el.apiKeyInput.value = storedKey;
      if(el.apiKeyInput) el.apiKeyInput.addEventListener('change', ()=>{ localStorage.setItem('yt_api_key', el.apiKeyInput.value.trim()); });
    })();

    function copyToClipboard(text){ navigator.clipboard.writeText(text).then(()=> alert('Copied to clipboard')).catch(()=> alert('Copy failed')); }

    function exportCSV(videos){
      if(!videos || videos.length===0){ alert('No results to export'); return; }
      const rows = [['title','channel','published','views','likes','comments','url']];
      videos.forEach(v=>{
        const title = (v.snippet && v.snippet.title) ? v.snippet.title.replace(/"/g,'""') : '';
        rows.push([`"${title}"`, v.snippet?.channelTitle||'', v.snippet?.publishedAt||'', v.statistics?.viewCount||0, v.statistics?.likeCount||0, v.statistics?.commentCount||0, `https://youtu.be/${v.id}`]);
      });
      const csv = rows.map(r=> r.join(',')).join('\\n');
      const blob = new Blob([csv], {type: 'text/csv'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = 'yt-results.csv'; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    }

    function saveSearchHistory(keyword){ if(!keyword) return; let h = JSON.parse(localStorage.getItem('yt_search_history')||'[]'); h = h.filter(x=>x!==keyword); h.unshift(keyword); if(h.length>10) h.pop(); localStorage.setItem('yt_search_history', JSON.stringify(h)); renderHistory(); }
    function renderHistory(){
      if(!el.historyList) return;
      const h = JSON.parse(localStorage.getItem('yt_search_history')||'[]');
      if(h.length===0){ el.historyList.textContent = '—'; return; }
      el.historyList.innerHTML = h.map(k=>`<a href="#" class="small history-link" data-key="${encodeURIComponent(k)}">${k}</a>`).join(' • ');
      // attach click handlers
      Array.from(el.historyList.querySelectorAll('.history-link')).forEach(a=>{
        a.addEventListener('click', function(e){ e.preventDefault(); const v = decodeURIComponent(this.getAttribute('data-key')); if(el.keyword) el.keyword.value = v; analyzeKeyword(); });
      });
    }
    renderHistory();

    document.addEventListener('click', function(e){
      if(e.target && e.target.id==='copyBtn'){ copyToClipboard(document.getElementById('results').innerText); }
      if(e.target && e.target.id==='exportBtn'){ if(window._lastResults) exportCSV(window._lastResults); else alert('No results to export'); }
      if(e.target && e.target.id==='copyTitles'){ const titles = Array.from(document.querySelectorAll('#titleSuggestions .small')).map(n=>n.textContent).join('\\n'); copyToClipboard(titles); }
    });

  }); // end onReady
})(); // end IIFE
