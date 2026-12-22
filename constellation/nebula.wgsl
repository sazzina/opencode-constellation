// The field lives in topic coordinates, so it stays attached through pan and zoom.
// Only the dust moves. Landmarks and their click targets live in the UI above it.
fn hash(p: vec2<f32>) -> vec3<f32> {
    var a = fract(p.xyx * vec3<f32>(0.1031, 0.1030, 0.0973));
    a += dot(a, a.yzx + vec3<f32>(33.33));
    return fract((a.xxy + a.yzz) * a.zyx);
}

// Integer lattice values keep neighboring cells continuous even for
// branches with large seed offsets. Avoid rounding drift across cell seams.
fn lattice(p: vec2<i32>) -> f32 {
    var h = bitcast<u32>(p.x)*0x9e3779b9u + bitcast<u32>(p.y)*0x85ebca6bu;
    h = (h ^ (h >> 16u))*0x7feb352du;
    h = (h ^ (h >> 15u))*0x846ca68bu;
    return f32(h ^ (h >> 16u)) / 4294967296.0;
}
fn noise(p: vec2<f32>) -> f32 {
    let i = vec2<i32>(floor(p));
    let r = fract(p);
    let t = r*r*(3.0-2.0*r);
    return mix(
        mix(lattice(i), lattice(i+vec2<i32>(1,0)),t.x),
        mix(lattice(i+vec2<i32>(0,1)),lattice(i+vec2<i32>(1,1)),t.x),
        t.y
    );
}

// Trilinear density samples in topic space. Ray samples at different depths
// share the lattice, so the haze has depth as the eye moves.
fn volume(p: vec3<f32>) -> f32 {
    let i = floor(p);
    let r = fract(p);
    let w = r*r*(3.0-2.0*r);
    let xy = i.xy + vec2<f32>(37.0, 17.0)*i.z;
    let a = hash(xy);
    let b = hash(xy + vec2<f32>(1.0, 0.0));
    let c = hash(xy + vec2<f32>(0.0, 1.0));
    let d = hash(xy + vec2<f32>(1.0, 1.0));
    let iz = vec2<f32>(37.0, 17.0);
    let back = mix(mix(a.x,b.x,w.x),mix(c.x,d.x,w.x),w.y);
    let front = mix(mix(hash(xy+iz).x,hash(xy+iz+vec2<f32>(1.0,0.0)).x,w.x),
                    mix(hash(xy+iz+vec2<f32>(0.0,1.0)).x,hash(xy+iz+1.0).x,w.x),w.y);
    return mix(back,front,w.z);
}

// Distant dust uses the same samples as palette.js. A slowly changing density
// field separates cool gas from the backlit copper dust below the ridge.
fn swatch(rgb: u32) -> vec3<f32> {
    return vec3<f32>(f32(rgb >> 16u), f32((rgb >> 8u) & 255u), f32(rgb & 255u)) / 255.0;
}

// One candidate per patch of sky. Keep the old density and spread of
// brightness without sending thousands of distant stars through the UI.
fn distantStars(pixel: vec2<f32>, dimensions: vec2<f32>, base: vec3<f32>) -> vec3<f32> {
    let spacing = max(16.0, sqrt(dimensions.x * dimensions.y / 4800.0));
    let cell = floor(pixel / spacing);
    let rnd = hash(cell + vec2<f32>(17.0, 53.0));
    if (rnd.z >= 0.4) { return base; }
    let intensity = rnd.z * rnd.z * 6.25;
    let power = intensity * intensity;
    let bright = power > 0.86;
    let margin = select(1.5, 5.0, bright);
    let center = cell * spacing + margin + (spacing - 2.0 * margin) * rnd.xy;
    let d = abs(pixel - center);
    if (max(d.x, d.y) > select(1.5, 7.5, bright)) { return base; }
    let tint = mix(swatch(0xB9D2FEu), swatch(0xFFFFFFu), rnd.y);
    let tone = select(tint, swatch(0xF4DFB8u), rnd.x < 0.2);
    if (!bright) {
        let width = 0.74 + 0.63 * power;
        let cover = clamp(0.5 + 0.5 * width - d, vec2<f32>(0.0), vec2<f32>(1.0));
        return mix(base, tone, cover.x * cover.y * (0.157 + 0.843 * power));
    }
    let excess = (power - 0.86) / 0.14;
    let radius = 0.83 + 1.16 * excess * excess * excess;
    let r = length(d);
    let halo = 0.21 * exp(-r*r / (3.8 * radius * radius));
    let core = 0.81 * (1.0 - smoothstep(radius - 0.65, radius + 0.65, r));
    return mix(base, tone, min(1.0, core + halo));
}

fn detail(xy: vec2<f32>) -> f32 {
    var p = xy;
    var sum = 0.0;
    var gain = 0.52;
    for (var n = 0; n < 5; n++) {
        sum += gain * noise(p);
        p = vec2<f32>(1.62*p.x - 1.33*p.y, 1.33*p.x + 1.62*p.y) + vec2<f32>(5.3,7.7);
        gain *= 0.49;
    }
    return sum;
}

fn atmosphere(uv: vec2<f32>, time: f32, base: vec3<f32>, eye:vec2<f32>) -> vec3<f32> {
    let p = (uv - 0.013*eye)*vec2<f32>(6.1,3.7) + vec2<f32>(3.4,8.9);
    let warp = vec2<f32>(detail(p), detail(p+vec2<f32>(1.5,7.3))) - 0.5;
    let fold = detail(p*2.1 + warp*2.9 + vec2<f32>(time*0.006,0.0));
    let ridge = uv.y - 0.56 - 0.058*sin(uv.x*12.0-1.6) - warp.y*0.39 - 0.085*(fold-0.5);
    // Outside the dust bank its highlights contribute exactly zero.
    if (ridge >= 0.37) { return base; }
    let filament = detail(p*4.7 + warp*4.0 + fold - eye*0.14);
    let bank = smoothstep(-0.029,0.026,ridge) * (1.0-smoothstep(0.045,0.37,ridge));
    // Thin, broken highlights along the boundary of the two dust layers.
    let edge = ridge + 0.033*(filament-0.5);
    let rim = 1.0 - smoothstep(0.0,0.027,abs(edge));
    var vein = 0.0;
    if (ridge > -0.04) {
        vein = detail(p*8.1 + vec2<f32>(3.0*filament,5.0*fold) + warp*7.0 - eye*0.57);
    }
    let lip = 1.0 - smoothstep(0.0,0.009,abs(edge + 0.025*(vein-0.5)));
    let density = smoothstep(0.21,0.84,0.65*fold+0.35*filament);
    let blue = mix(swatch(0x173670u),swatch(0x2275A6u),density);
    let cool = mix(base, blue, (0.065+0.46*density) * smoothstep(0.0,0.75,uv.x) * (1.0-smoothstep(0.0,0.18,ridge)));
    let dust = mix(swatch(0x2F2123u),swatch(0xB6784Fu),density*density);
    let copper = mix(cool,dust,bank*(0.49+0.45*vein));
    let lit = mix(copper,swatch(0xF2C687u),rim*(0.025+0.39*density*filament)+lip*vein*density*0.31);
    return mix(lit,base,smoothstep(0.28,0.75,max(base.b,base.r)));
}

// Radii in reference pixels, measured at the stars centered on (746,130)
// and (831,233). Diffraction fades both along each ray and across it.
fn starlight(pixel: vec2<f32>, size: f32, cool: bool, power: f32, sky: vec4<f32>) -> vec4<f32> {
    let scale = clamp(size * 0.0061, 0.45, 1.35) * (0.23 + 0.77*power*power);
    let p = abs(pixel) / scale;
    let r = length(p);
    let brilliant = power > 0.9;
    if (r > select(65.0,160.0,brilliant)) { return sky; }

    let warm = select(1.18, 1.0, cool);
    let inner = select(swatch(0xFAEEF2u),swatch(0xEBEAFFu),cool);
    let outer = select(swatch(0xD5DADBu),swatch(0x98A5E0u),cool);
    let halo = select(swatch(0xB2A19Bu),swatch(0x41429Cu),cool);
    let light = mix(sky,vec4<f32>(halo,1.0),0.56*exp(-r*r/565.0));
    let core = 1.0-smoothstep(3.6,18.6*warm,r);
    let center = vec4<f32>(mix(inner,swatch(0xFFFFFFu),1.0-smoothstep(2.0,10.0,r)),1.0);
    let peak = min(1.0, 0.48 + 0.52*power);

    // Dim stars have round cores. The middle range has a short glint.
    if (power < 0.63) { return mix(light,center,core*peak); }
    // Mirror the vertical axis and the two diagonals in all four quadrants.
    let across = min(p.x, abs(0.5*p.x - 0.8660254*p.y));
    let spread = warm * (1.12 + 1.65 * exp(-r*r/310.0)) + 0.17/scale;
    let q = vec2<f32>(across, p.y*1.54) / spread;
    let width = 0.77*exp(-q*q) + 0.23*exp(-0.16*q*q);
    let tail = (1.0-smoothstep(59.0,160.0,r)) / (1.0+pow(r/(37.0*warm),1.85));
    let short = 1.0-smoothstep(16.0,34.0,r);
    let reach = select(0.54*(1.0-smoothstep(11.0,46.0,r)),1.0,brilliant);
    let rays = max(width.x*tail, width.y*short*0.83) * reach;
    let tint = mix(inner,outer,smoothstep(15.0,68.0,r));
    return mix(mix(light,vec4<f32>(tint,1.0),rays),center,core*peak);
}

// A sparse foreground plane moves further than the resolved star field.
// Proximity to the camera changes both apparent size and focus.
fn foreground(uv: vec2<f32>, eye: vec2<f32>, dimensions: vec2<f32>, depth: f32, t:f32, sky: vec3<f32>) -> vec3<f32> {
    let magnify=1.0+0.22*sin(depth*1.67);
    let pos = (uv-0.5)*dimensions/(116.0*magnify) + eye*0.84 + vec2<f32>(0.007,-0.009)*t;
    let grain=hash(floor(pos));
    let distance=length(fract(pos) - 0.15 - grain.xy*0.7);
    let focus = smoothstep(0.7,1.0,grain.z);
    let radius=0.002+focus*0.084;
    let alpha = (1.0-smoothstep(0.0,radius,distance))*focus;
    let tint = mix(swatch(0xB9D2FEu),swatch(0xFFE8CCu),grain.x);
    return mix(sky,tint,alpha*0.18);
}

// The fine, partially resolved population is sampled in the gas volume.
// Larger stars have their own trajectories in gravity.js.
fn motes(p:vec2<f32>) -> f32 {
    let rnd = hash(floor(p));
    let d = (fract(p)-0.5) - (rnd.xy-0.5)*0.70;
    let power = rnd.z*rnd.z;
    let d2 = dot(d,d);
    let r = 0.082 + 0.072*power;
    return (0.08+0.80*power) * exp(-1.9*d2/(r*r)) * (1.0-smoothstep(0.012,0.0225,d2));
}

fn nebula(point:vec2<f32>, eye:vec2<f32>, hue:vec3<f32>, seed:u32, sky:vec4<f32>, time:f32, light:f32, offset:vec2<f32>) -> vec4<f32> {
    let phase = f32(seed%131u);
    let origin = vec3<f32>(f32(seed%31u)*3.65, f32(seed%71u)*1.73, f32(seed%43u)*0.7);
    let envelope = 1.0 - smoothstep(1.08, 1.74, length(point));
    let wind = 0.057 * vec3<f32>(sin(phase+time*0.14), cos(phase-time*0.09), sin(phase*3.0+time*0.16));
    let lit = select(swatch(0xFFE8CCu),swatch(0xEBEAFFu),hue.b > hue.r);
    var color = sky;
    // Soft overlapping layers keep the silhouette round. Low-frequency
    // variations change the amount of light in the mist, never its outline.
    for (var j=0; j<7; j++) {
        let z = f32(j-3)*0.32;
        let lag = offset*(0.47+0.29*z);
        let pos = vec3<f32>(point*(1.0-0.25*z) + 0.31*eye*z-lag,z);
        let d2 = dot(pos,pos);
        // Skip only the optically negligible fringe of each layer.
        let weight = exp(-1.85*d2) * envelope;
        if (weight < 0.001) { continue; }
        let q = origin + (pos+wind)*1.45;
        let haze = 0.76*volume(q) + 0.24*volume(q*2.45);
        let density = weight * (0.35+1.3*haze);
        let mist = mix(hue,lit,0.25*exp(-3.8*d2));
        color = mix(color,vec4<f32>(mist,1.0),0.126*light*density);
        let grit = motes(pos.xy*(11.0+2.0*f32(j)) + origin.xy + 9.0*wind.xy + 7.1*z + haze);
        color = mix(color,vec4<f32>(lit,1.0),0.71*grit*light*density);
    }
    return color;
}

// One screen-space lookup spans a 3x3 neighborhood of the projected 3D
// population. Sampling cell centers preserves subpixel positions across bins.
fn grains(point:vec2<f32>, tile:vec2<i32>, size:f32) -> vec2<f32> {
    let grid = point*10.0+18.0;
    let center = vec2<i32>(floor(grid));
    var amount = vec2<f32>(0.0);
    for (var y=-1;y<=1;y++) {
        for (var x=-1;x<=1;x++) {
            let cell = center+vec2<i32>(x,y);
            if (any(cell<vec2<i32>(0)) || any(cell>=vec2<i32>(36))) { continue; }
            let coord = tile + vec2<i32>(2*cell.x,cell.y);
            for (var n=0;n<2;n++) {
                let v = textureLoad(t_tex0,coord+vec2<i32>(n,0),0);
                if (v.a < 0.01) { break; }
                let data = rune_linear_to_srgb(v.rgb);
                let delta = (vec2<f32>(cell)+data.xy-grid);
                let z = (data.z-0.5)*3.2;
                let dist = dot(delta,delta);
                if (dist >= 1.0) { continue; }
                let blur = smoothstep(0.65,1.3,z);
                let scale = clamp(110.0/size,0.55,1.85);
                let r = min(0.42, (0.054+0.115*v.a+0.038*z+0.21*blur)*scale);
                let core = exp(-1.6*dist/(r*r));
                let halo = exp(-1.4*dist/(0.042+6.0*r*r));
                let radiance = (core + (0.13+0.25*v.a)*halo)*v.a*(0.95+0.26*z)*(1.0-0.75*blur);
                let near = smoothstep(-0.38,0.4,z);
                amount += vec2<f32>(1.0-near,near)*radiance*(1.0-smoothstep(0.57,1.0,dist));
            }
        }
    }
    return amount*(1.0-smoothstep(1.31,1.73,length(point)));
}

@fragment
fn fs_main(in: RuneShaderIn) -> @location(0) vec4<f32> {
    let dimensions = vec2<f32>(rune_param(0u),rune_param(1u));
    let pixel = in.uv*dimensions;
    let eye = vec2<f32>(rune_param(3u), rune_param(5u));
    let depth = rune_param(7u);
    // New levels are re-based in the scene, but the distant field moves
    // continuously through the camera flight. Keep enough overscan at the edges.
    let time = rune_param(6u);
    // Negative counts mark transparent batches above the base sky.
    let count = rune_param(2u);
    var color = vec4<f32>(0.0);
    if (count >= 0.0) {
        let uv = in.uv * 0.964 + 0.018 + 0.008*eye;
        let base = rune_sample_srgb(uv);
        let distant = uv + 0.009*eye + vec2<f32>(0.073,-0.045)*sin(depth*0.81);
        let sky = distantStars(uv*dimensions, dimensions, base.rgb);
        color = vec4<f32>(atmosphere(distant,time,sky,eye),base.a);
    }

    for (var k = 0u; k < 8u; k++) {
        if (f32(k) >= abs(count)) { break; }
        // The low byte of the seed encodes the size of the whole branch.
        let i = 8u + 7u*k;
        let opacity = rune_param(i+4u);
        if (opacity <= 0.0) { continue; }
        let xy = vec2<f32>(rune_param(i), rune_param(i+1u));
        let size = rune_param(i+2u);
        let packed = u32(rune_param(i+6u));
        let seed = packed >> 8u;
        let strength = f32(packed & 255u) / 255.0;
        let point = (pixel-xy) / max(1.0, size * select(1.12,1.17,seed%2u==0u));
        let radius = length(point);
        if (radius > 1.75) { continue; }
        let hue = swatch(u32(rune_param(i+3u)));
        let highlight = (0.47 + 0.84*strength) * select(1.0, 1.17, rune_param(4u) == f32(k));
        var offset = vec2<f32>(0.0);
        var sparks = vec2<f32>(0.0);
        if (rune_tex0_size().x >= 73.0) {
            // The surface is straight-alpha sRGB, with two samples per cell
            // and one extra column for the cloud's displacement.
            let tile = vec2<i32>(u_rune.tex[0].atlas_uv.xy)+vec2<i32>(0,36*i32(k));
            let value = textureLoad(t_tex0,tile + vec2<i32>(72,0),0);
            offset = (rune_linear_to_srgb(value.rgb).xy*255.0 - 128.0)/127.0;
            sparks = grains(point,tile,size)*highlight;
        }
        let glow = vec4<f32>(mix(hue,swatch(0xFFFFFFu),clamp(0.14+(sparks.x+sparks.y)*0.74,0.0,1.0)),1.0);
        // More distant stars shine through the column of gas. Nearby
        // particles pass in front of it, so the two populations cross in depth.
        let far = mix(color,glow,min(1.0,sparks.x));
        let field = nebula(point,eye,hue,seed,far,time,highlight,offset);
        let dust = mix(field,glow,min(1.0,sparks.y));
        let star = starlight(pixel-xy, size, hue.b > hue.r, 0.30 + 1.0*strength, dust);
        color = mix(color,mix(dust,star,rune_param(i+5u)),opacity);
    }
    if (count < 0.0) {
        // Interpolation above accumulates premultiplied color.
        return rune_from_srgb(vec4<f32>(color.rgb / max(color.a,0.00001),color.a));
    }
    let lit = foreground(in.uv,eye,dimensions,depth,time,color.rgb);
    return rune_from_srgb(vec4<f32>(min(lit, vec3<f32>(1.0)),color.a));
}
