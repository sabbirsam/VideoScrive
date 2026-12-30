// The small control bar shown while recording. It is hidden from screen capture by the main process.
const $ = (id) => document.getElementById(id), cmd = (c) => host.call('rec:cmd', c);
$('stop').onclick = () => cmd('stop'); $('pause').onclick = () => cmd('pause'); $('zi').onclick = () => cmd('zoomIn'); $('zo').onclick = () => cmd('zoomOut');
const clock = (s) => { s = Math.floor(s); const m = Math.floor(s / 60), h = Math.floor(m / 60); return (h ? h + ':' + String(m % 60).padStart(2, '0') : String(m).padStart(2, '0')) + ':' + String(s % 60).padStart(2, '0'); };
host.on('rec:state', (st) => {
  $('time').textContent = clock(st.seconds || 0); $('bar').classList.toggle('paused', !!st.paused); $('pause').textContent = st.paused ? 'Resume' : 'Pause';
  $('lvl').style.width = Math.round(Math.min(1, st.level || 0) * 100) + '%'; $('z').textContent = (Math.round((st.zoom || 1) * 100) / 100) + 'x';
});
