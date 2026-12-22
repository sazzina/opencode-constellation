// Only the glints move. The base traces and labels stay in native layers.
fn xy(i: u32) -> vec2<f32> {
    return vec2<f32>(rune_param(i), rune_param(i + 1u));
}

@fragment
fn fs_main(in: RuneShaderIn) -> @location(0) vec4<f32> {
    let p = in.uv * xy(0u);
    var light = vec3<f32>(0.0);
    var alpha = 0.0;
    for (var k = 0u; k < 6u; k++) {
        if (f32(k) >= rune_param(2u)) { break; }
        let i = 4u + 10u * k;
        let head = xy(i);
        let delta = p - head;
        if (any(abs(delta) > vec2<f32>(56.0))) { continue; }

        let rgb = u32(rune_param(i + 8u));
        let tint = vec3<f32>(f32(rgb >> 16u), f32((rgb >> 8u) & 255u), f32(rgb & 255u)) / 255.0;
        let gain = rune_param(i + 9u);
        let d2 = dot(delta, delta);
        let core = exp(-d2 * 0.31);
        let bloom = 0.54 * exp(-d2 * 0.036) + 0.15 * exp(-d2 * 0.006);
        var tail = 0.0;
        var offset = 0.0;
        var a = head;
        for (var j = 1u; j <= 3u; j++) {
            let b = xy(i + 2u * j);
            let ab = b - a;
            let n = length(ab);
            if (n > 0.001) {
                let t = clamp(dot(p - a, ab) / (n * n), 0.0, 1.0);
                let dist = p - (a + t * ab);
                let coverage = exp(-dot(dist, dist) * 0.78);
                tail = max(tail, coverage * (1.0 - smoothstep(0.0, 42.0, offset + t * n)));
                offset += n;
            }
            a = b;
        }
        let hot = clamp(1.35 * core + 0.79 * tail, 0.0, 1.0);
        let strength = min(1.0, (hot + bloom) * gain);
        light += strength * mix(tint, vec3<f32>(1.0), hot);
        alpha += strength;
    }
    return rune_from_srgb(vec4<f32>(light / max(alpha, 0.0001), min(1.0, alpha)));
}
