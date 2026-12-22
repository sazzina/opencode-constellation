// Stretched noise in coordinates along and across the connection keeps the
// dust attached to the arc as the map moves.
fn grain(p: vec2<f32>) -> f32 {
    var a = fract(p.xyx * vec3<f32>(0.1031, 0.1030, 0.0973));
    a += dot(a, a.yzx + 33.33);
    return fract((a.x + a.y) * a.z);
}

fn mist(p: vec2<f32>) -> f32 {
    let i = floor(p);
    let f = fract(p);
    let t = f*f*(3.0-2.0*f);
    return mix(mix(grain(i), grain(i+vec2<f32>(1,0)), t.x),
               mix(grain(i+vec2<f32>(0,1)), grain(i+1.0), t.x), t.y);
}

@fragment
fn fs_main(in: RuneShaderIn) -> @location(0) vec4<f32> {
    let pixel = in.uv * vec2<f32>(rune_param(0u), rune_param(1u));
    let a = vec2<f32>(rune_param(2u), rune_param(3u));
    let ab = vec2<f32>(rune_param(4u), rune_param(5u)) - a;
    let lift = vec2<f32>(0.0, 4.0 * rune_param(6u));
    let hot = rune_param(7u);
    let span = max(1.0, length(ab));
    // Start on the chord, then project onto the local tangent of the parabola.
    var t = clamp(dot(pixel-a, ab)/(span*span), 0.0, 1.0);
    for (var i = 0; i < 3; i++) {
        let tangent = ab + lift*(2.0*t-1.0);
        let delta = pixel-a-ab*t + lift*t*(1.0-t);
        t = clamp(t + dot(delta,tangent)/max(1.0,dot(tangent,tangent)), 0.0, 1.0);
    }
    let delta = pixel-a-ab*t + lift*t*(1.0-t);
    if (dot(delta,delta) > 1024.0) { return vec4<f32>(0.0); }
    let tangent = ab + lift*(2.0*t-1.0);
    let across = length(delta) * select(-1.0, 1.0, tangent.x*delta.y >= tangent.y*delta.x);
    let width = (1.0 + 0.38*(2.0*t-1.0)*(2.0*t-1.0)) * (1.0 + 0.12*hot);
    let p = vec2<f32>(t*span/42.0, across/(8.0*width));
    let warp = mist(p + vec2<f32>(2.1,3.6)) - 0.5;
    let q = p*2.7 + vec2<f32>(0.0,warp*2.4);
    let fold = mist(q) - 0.5;
    let dust = mist(q*2.3 + fold) - 0.5;
    let d = across/width + (warp*3.8 + fold*1.8 + dust*0.7)*smoothstep(0.0,0.1,min(t,1.0-t));
    let core = exp(-d*d*0.31);
    let veil = exp(-d*d*0.039);
    let glow = exp(-d*d*0.0075);
    let density = 1.0 + fold*0.94 + dust*0.68 + (mist(q*6.0)-0.5)*0.44;
    let alpha = (0.075*core + (0.12*veil + 0.055*glow)*density) * (1.0+0.52*hot);
    let tint = mix(vec3<f32>(0.43,0.60,0.86), vec3<f32>(0.86,0.91,1.0), 0.38*veil+0.35*core+0.1*hot);
    return rune_from_srgb(vec4<f32>(tint, min(0.49,alpha)));
}
