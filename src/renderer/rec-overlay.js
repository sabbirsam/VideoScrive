// Over the recorded screen: countdown and highlight before recording, then a frame around an area while recording.
const $ = (id) => document.getElementById(id); let timer = null;
host.on('rec:state', (st) => {
  if (!st || !st.overlay) return; clearInterval(timer);
  const area = $('area'), r = st.rect;
  if (r) Object.assign(area.style, { display: 'block', left: r.x * 100 + '%', top: r.y * 100 + '%', width: r.w * 100 + '%', height: r.h * 100 + '%' }); else area.style.display = 'none';
  if (st.overlay === 'countdown') {
    let n = Math.max(1, Math.round(st.seconds || 3)); $('edge').style.opacity = r ? 0 : 1; $('num').style.display = 'block'; $('label').style.display = 'block'; $('label').textContent = r ? 'Recording this area' : 'Recording this screen'; area.classList.remove('rec');
    $('num').textContent = n; timer = setInterval(() => { n--; if (n <= 0) { clearInterval(timer); $('num').style.display = 'none'; $('label').style.display = 'none'; $('edge').style.opacity = 0; } else $('num').textContent = n; }, 1000);
  } else if (st.overlay === 'frame') { $('num').style.display = 'none'; $('label').style.display = 'none'; $('edge').style.opacity = 0; area.classList.add('rec'); }
});
