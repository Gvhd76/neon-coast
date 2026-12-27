import * as THREE from 'three';

// Which side of a thin sheet (cloth, glass, a pot) the eye is on.
//
// The graphics chips of some phones answer that wrongly: gl_FrontFacing is false for the outside of
// a garment, so its normals were turned to point away from the eye. Black cloth then showed nothing
// but the backlight on it, and looked cream. The normal itself tells the side just as well, so no
// shader of the game asks the chip any more.
const ASK = 'float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;';
const TELL = `#if defined( DOUBLE_SIDED ) && ! defined( FLAT_SHADED )
	float faceDirection = dot( vNormal, vViewPosition ) < 0.0 ? - 1.0 : 1.0;
#else
	float faceDirection = 1.0;
#endif`;

const chunk = THREE.ShaderChunk.normal_fragment_begin;
if (chunk.includes(ASK)) THREE.ShaderChunk.normal_fragment_begin = chunk.replace(ASK, TELL);
else if (!chunk.includes(TELL)) console.warn('[facing] three.js has changed: the side of cloth is asked of the chip again');

/** GLSL: 1 on the outside of a garment, 0 inside it (a little past the edge still counts as outside). */
export const OUTSIDE = 'dot( normalize( vNormal ), normalize( vViewPosition ) ) > -0.2';
