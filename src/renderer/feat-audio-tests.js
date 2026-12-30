// Self tests for the 10-band equalizer and for choosing a sound track.
import { exportVideo } from './exporter.js';
import { EQ_PRESETS } from '../core/audio.js';

export async function selftests({ app, test, ok, near, base, fresh, mk, wait, callTool }) {
  const hold = async (f, ms = 8000) => { for (let i = 0; i < ms / 100; i++) { if (f()) return true; await wait(100); } return false; };
  const tmp = async (f) => (await host.call('test:make', { name: 'x.wav', args: ['-f', 'lavfi', '-i', 'anullsrc', '-t', '0.1'] })).replace('x.wav', f);
  // The tones are stereo: a mono file is 3 dB louder in the preview than in the export, with or without the equalizer.
  // Peak and pitch of the left channel of the exported mix, measured on the second second.
  const exported = async (name) => {
    const out = await exportVideo(app.project, { format: 'wav', out: await tmp(name) }), file = (await host.call('media:probe', out)).path;
    const d = (await new OfflineAudioContext(2, 48000, 48000).decodeAudioData(await (await fetch('wvs://app/__media?path=' + encodeURIComponent(file))).arrayBuffer())).getChannelData(0).slice(48000, 96000);
    let peak = 0, ups = 0; for (let i = 0; i < d.length; i++) { peak = Math.max(peak, Math.abs(d[i])); if (i && d[i - 1] < 0 && d[i] >= 0) ups++; }
    return { peak, hz: (ups * 48000) / d.length };
  };
  // The same two numbers from the live preview.
  const live = async () => {
    app.player.seek(0); await wait(500); app.player.play(); await wait(700);
    const ac = app.player.ac, a = ac.createAnalyser(), bus = () => app.player.buses.get(app.project.clips[0].trackId); a.fftSize = 8192; bus().bal.output.connect(a); await wait(500);
    const d = new Float32Array(8192); a.getFloatTimeDomainData(d); app.player.pause(); bus().bal.output.disconnect(a);
    let peak = 0, ups = 0; for (let i = 0; i < d.length; i++) { peak = Math.max(peak, Math.abs(d[i])); if (i && d[i - 1] < 0 && d[i] >= 0) ups++; }
    return { peak, hz: (ups * ac.sampleRate) / d.length };
  };
  const only = async (file) => { fresh(); await app.importFiles([file]); return app.exec('add_clip', { mediaId: app.project.media[0].id, start: 0 }).id; };

  await test('a file with two sound tracks plays and exports the chosen one', async () => {
    const two = await mk('two-tracks.mp4', '-f', 'lavfi', '-i', 'sine=440:d=3', '-f', 'lavfi', '-i', 'sine=880:d=3', '-f', 'lavfi', '-i', 'color=black:s=320x180:r=30:d=3', '-map', '2:v', '-map', '0:a', '-map', '1:a', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-metadata:s:a:0', 'language=eng', '-metadata:s:a:1', 'language=fra');
    const id = await only(two), m = app.project.media[0];
    ok(m.audioStreams?.length === 2 && m.audioStreams[1].language === 'fra', 'tracks ' + JSON.stringify(m.audioStreams));
    near((await exported('track0.wav')).hz, 440, 5, 'first track pitch');
    app.side = 'props'; app.select([id]);
    await callTool(app, 'set_clip', { clipIds: [id], audioStream: 1 });
    near((await exported('track1.wav')).hz, 880, 5, 'second track pitch');
    app.player.seek(0); ok(await hold(() => [...app.player.items.values()][0]?.fx), 'the chosen track was not loaded');
    near((await live()).hz, 880, 20, 'preview pitch');
    await callTool(app, 'set_clip', { clipIds: [id], audioStream: 0 }); app.player.invalidate(); await wait(300);
    ok(![...app.player.items.values()][0].fx, 'still playing the extracted track');
    near((await live()).hz, 440, 15, 'back to the first track');
  });

  await test('the 10-band equalizer boosts its own band, live as in the export', async () => {
    const tone = async (hz) => only(await mk(`tone${hz}.wav`, '-f', 'lavfi', '-i', `sine=${hz}:r=48000:d=3`, '-af', 'pan=stereo|c0=c0|c1=c0'));
    const boost = [0, 0, 12, 0, 0, 0, 0, 0, 0, 0], gain = {}, heard = {};
    for (const hz of [125, 4000]) {
      const id = await tone(hz), flat = await exported(`flat${hz}.wav`);
      await callTool(app, 'set_eq', { clipIds: [id], bands: boost });
      const loud = await exported(`boost${hz}.wav`); gain[hz] = loud.peak / flat.peak;
      if (hz === 125) heard[hz] = { live: (await live()).peak, file: loud.peak };
    }
    near(gain[125], 3.98, 0.25, '125 Hz gain'); near(gain[4000], 1, 0.05, '4 kHz gain');
    near(heard[125].live, heard[125].file, heard[125].file * 0.08, 'preview level');
    await callTool(app, 'set_eq', { clipIds: [app.project.clips[0].id], preset: 'Telephone' });
    ok(app.project.clips[0].eq.bands.join() === EQ_PRESETS.Telephone.join(), 'preset');
    return `125 Hz x${gain[125].toFixed(2)}, 4 kHz x${gain[4000].toFixed(2)}, live ${heard[125].live.toFixed(3)} export ${heard[125].file.toFixed(3)}`;
  });

  await test('sound tab shows the equalizer and the sound track list', async () => {
    base(); const two = await mk('two-tracks-ui.mka', '-f', 'lavfi', '-i', 'sine=440:d=1', '-f', 'lavfi', '-i', 'sine=880:d=1', '-map', '0:a', '-map', '1:a', '-c:a', 'flac');
    const id = await only(two); app.side = 'props'; app.select([id]); await wait(150);
    const tab = [...document.querySelectorAll('.side .tabs button')].find((b) => b.textContent.trim() === 'Audio'); ok(tab, 'no Audio tab'); tab.click(); await wait(150);
    // The Audio tab remembers its last sub-tab, so go back to Basic first.
    [...document.querySelectorAll('.side button')].find((b) => b.textContent.trim() === 'Basic')?.click(); await wait(150);
    const text = (s) => [...document.querySelectorAll(s)].map((x) => x.textContent);
    ok(text('.pane .slide > span').filter((t) => /Hz$/.test(t)).length === 10, 'ten sliders');
    const pickers = [...document.querySelectorAll('.pane .field')], track = pickers.find((f) => f.textContent.startsWith('Sound track'))?.querySelector('select'), preset = pickers.find((f) => f.textContent.startsWith('Preset'))?.querySelector('select');
    ok(track?.options.length === 2 && preset, 'pickers missing');
    preset.value = 'Rock'; preset.dispatchEvent(new Event('change')); await wait(150);
    ok(app.project.clips[0].eq.bands.join() === EQ_PRESETS.Rock.join(), 'preset picker');
    const s = [...document.querySelectorAll('.pane .field')].find((f) => f.textContent.startsWith('Sound track')).querySelector('select'); s.value = '1'; s.dispatchEvent(new Event('change'));
    ok(app.project.clips[0].audioStream === 1, 'track picker');
  });
}
