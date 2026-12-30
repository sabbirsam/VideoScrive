// 3D motion graphics settings: defaults and checking. Shared by the main process and tests; no DOM or Node APIs.
// Off until the user turns it on (AI > 3D motion graphics), in the app or through MCP.
export const THREE_LOOKS = ['studio', 'product', 'neon', 'cinematic', 'sunset'];
export const THREE_DEFAULTS = { enabled: false, look: 'studio', quality: 'high', bloom: true, shadows: true, dof: false, fog: true, exposure: 1 };
export function threeSettings(all) { return { ...THREE_DEFAULTS, ...((all && all.three) || {}) }; }
// The 3D options a scene is drawn with: the scene's own choices over the saved defaults, checked.
export function threeOptions(given, saved) {
  const o = { ...saved, ...(given && typeof given === 'object' ? given : {}) }; delete o.enabled;
  if (!THREE_LOOKS.includes(o.look)) o.look = 'studio';
  if (!['draft', 'high', 'ultra'].includes(o.quality)) o.quality = 'high';
  o.bloom = typeof o.bloom === 'number' ? Math.max(0, Math.min(3, o.bloom)) : o.bloom !== false;
  o.shadows = o.shadows !== false; o.dof = !!o.dof; o.fog = o.fog !== false; o.exposure = Math.max(0.2, Math.min(3, +o.exposure || 1));
  if (o.background !== undefined && typeof o.background !== 'string') delete o.background;
  return o;
}

