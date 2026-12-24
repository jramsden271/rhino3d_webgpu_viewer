# Mean radiant temperature: method, sources and gaps

How the viewer works out the mean radiant temperature (MRT) for a person, which radiation it counts,
where the method comes from, and what it leaves out. It covers the **Radiant temperature** widget and
the MRT that goes into the UTCI in **Thermal comfort**. The README says how to use them.

Written on 24 December 2026 from the code on `develop`. If the code changes, change this too.

**In short:** the radiation a person takes in is added up, from the sun, skylight, reflected light, warm
surfaces and the cold sky, and turned into a temperature. The light on the body follows SolarCal
(ASHRAE 55). The reflected light and warm surfaces are this project's own method, based on what the person
sees. An older way of adding the parts up, as SolarCal and ladybug-comfort do, is kept as a setting to compare with. It suits comparing places, times and designs. It has not been checked against
measurements, and [some gaps](#known-gaps) can move the result by several degrees.

## What MRT is

The MRT is the temperature that surroundings would have, if they were all at one temperature and
perfect emitters, for a person to take in the same radiation as they do in the real place [1]. Outdoors
it is mostly about the sun, and it can be tens of degrees above the air temperature.

## What is counted

| Radiation | Counted | How |
| --- | --- | --- |
| Direct sun on the person | Yes | SolarCal, if the person is in sunlight |
| Skylight (diffuse) on the person | Yes | SolarCal, by the share of the sky's light they see |
| Sun and skylight reflected once off the ground, walls and other surfaces | Yes | By what the person sees, spread evenly in all directions |
| Light reflected more than once | No | |
| Mirror-like reflections, such as sun off glass | No | [#29](https://github.com/jramsden271/rhino3d_webgpu_viewer/issues/29) |
| Sun through glass and tree canopies | Yes | By the material's solar transmittance |
| What is behind glass and tree canopies | Yes, one layer | Drawn a second time without them |
| Long-wave from the sky | Yes | From the weather file's horizontal infrared radiation |
| Long-wave from surfaces warmed by the sun and sky at that moment | Yes | A steady heat balance for each material |
| Long-wave from heat stored earlier, and surfaces cooler than the air | No | [#28](https://github.com/jramsden271/rhino3d_webgpu_viewer/issues/28) |
| Cold sky mirrored in surfaces, mostly bare metal | Yes | By 1 − emissivity |

## Inputs

- **Weather file**, at the date and time shown, interpolated between its hourly records: air temperature,
  direct normal radiation (`DNI`), diffuse horizontal radiation (`DHI`) and horizontal infrared radiation (`IR`).
- **The sun's position**, from the location, date and time.
- **The person**: standing or sitting, the way they face, and where they are. Everything is worked out at one
  point, the middle of the body: 1.1 m above the ground standing, 0.6 m sitting. While walking or driving it
  is the eye.
- **The model** as shown. Hidden layers and objects neither shade nor reflect.
- **Energy materials**, by layer: solar reflectance and transmittance, emissivity, thermal properties
  and evaporative share. See `src/energymaterials.js`.

## The calculation

There are two methods, chosen by **Method** in the Radiant temperature widget. They share the same light and
surfaces (parts 1 to 4 below) and differ in how they put them together. `Ta` is the air temperature, °C. The code is
`comfortFor` in `src/main.js`, with the formulas in `src/utci.js`.

### Full balance (the default)

Added on 24 December 2026 ([#30](https://github.com/jramsden271/rhino3d_webgpu_viewer/issues/30)); `radiantBalance`
in the code. It adds up what the body absorbs, `S` (W/m²), then finds the temperature all round that would give as much:

```
S   = 0.7 × (E_sun + E_sky + E_reflected) + 0.95 × L
MRT = ( S / (0.95 × σ) )^¼ − 273.15
```

`L` is the long-wave reaching the body, averaged over the sphere of directions round it:

```
L = 0.5 × s_long × IR  +  Σ w × [ ε × σ × T_surface⁴ + (1 − ε) × ( F × IR + (1 − F) × σ × Ta⁴ ) ]  +  the rest × σ × Ta⁴
```

- The first term is the sky, using the weather file's infrared directly. `s_long` is the share of the sky seen.
- The second is each surface seen: what it gives off at its own temperature (part 4), and what it mirrors. Here `w` is the
  share of the view times 1 − the long-wave transmittance, so a window counts in full and a canopy but for its gaps.
- Sky and surfaces fill the view, so the rest is normally nothing.

Surfaces of the same material are grouped by how much sun and sky they face (up to 128 groups a material), and each
group has its own temperature, never below the air's. If the file has no infrared, the sky is as warm as the air.

**The bars in the widget** are shares of the result, in proportion to what each part adds to `S`, so they add
up exactly. With this method a part has no size of its own: more sun makes every other bar slightly smaller.

### Parts added (as SolarCal and ladybug-comfort)

```
MRT = Ta + ΔT_sun + ΔT_sky light + ΔT_reflected + ΔT_warm surfaces + ΔT_cold sky
```

The rises are given under each part below. This treats radiation as a straight line, so it reads high in strong sun. It was
the only method before 24 December 2026.

### Short-wave: from light to temperature

With parts added, SolarCal [2, 3] turns radiation on the body, `E` (W/m² of the surface that exchanges radiation), into a rise in MRT:

```
ΔT = E × α / (ε × h_r) = E × 0.7 / (0.95 × 6) = 0.123 × E
```

`α` = 0.7 is how much sunlight skin and clothing absorb, `ε` = 0.95 is the body's emissivity, and
`h_r` = 6 W/m²K is the radiative heat transfer coefficient. SolarCal also has the fraction of the body
that exchanges radiation (0.725 standing, 0.696 sitting), which cancels out here.

### 1. Sun on the person

```
E_sun = f_p × DNI × τ
```

- `f_p` is the share of the body facing the sun, from ASHRAE 55's tables by posture, sun height and the
  angle from the person's front. With no facing set that angle is 135°, SolarCal's usual choice.
- `τ` is what gets through glass and canopies on the way. A ray goes from the person to the sun. Each
  see-through object it crosses multiplies `τ` by its solar transmittance, once for each object. Anything
  opaque means shade, and this part is then 0.
- With **Include simulated clouds** on, `DNI` is replaced by the beam between or under the drawn clouds.
  This affects only this part.

### 2. Skylight on the person

```
E_sky = 0.5 × DHI × s
```

`s` is the share of the sky's light the person sees, 1 in the open. The view all round the person is drawn
onto a cube of 256 × 256 texels a face. Each block of 4 × 4 texels of sky counts by its size (solid angle) and by how bright
that part of the sky is in Perez's all-weather sky [4]. Sky seen through glass or a canopy counts by its
transmittance, if nothing else is behind it (see [Behind glass and trees](#behind-glass-and-trees)). The total from an open sky is always SolarCal's 0.5 × `DHI`: Perez's sky only changes how it is shared out.

### 3. Reflected light

Each surface the person sees reflects the light falling on it, once and evenly in all directions:

```
E_reflected = Σ  w × ρ × ( DNI × cosθ × lit  +  DHI × (1 + n_z) / 2 )
```

The sum is over every texel that sees a surface, above and below the horizon:

- `w`: the texel's share of the whole sphere round the person (for a surface seen through glass or a canopy, times its
  transmittance);
- `ρ`: the material's solar reflectance;
- `cosθ`: how square the surface faces the sun, and `lit`: how much of the sun reaches it (0–1), from a
  depth map drawn from the sun, tested once for each 2 × 2 texels;
- `(1 + n_z) / 2`: how much sky the surface faces by its tilt: 1 for level ground, ½ for a wall.

Averaging over the sphere treats the body as a small sphere for this part, not as a standing figure.
Where nothing is drawn below the horizon, open level ground in the sun is assumed, made of the material
straight below the person. In the open this gives the same as SolarCal's ground reflection,
0.5 × `ρ` × (`DNI` × sin(sun height) + `DHI`).

### Behind glass and trees

Added on 24 December 2026 ([#31](https://github.com/jramsden271/rhino3d_webgpu_viewer/issues/31)). Where the person sees something that lets
light through, the view is drawn again without any such objects, to find what is behind:

- **a surface**, such as the wall behind a window: its reflected light comes through by the solar transmittance, and its
  warmth by the long-wave transmittance (none through glass). It is tested for sun itself, allowing for the glass;
- **nothing, above the horizon**: the sky comes through, by the same shares;
- **nothing, below it**: sunlit open ground, as anywhere nothing is drawn.

However many see-through objects are in the way, only the nearest one's transmittance counts.

### 4. Warm surfaces

Each surface's temperature above the air is a steady balance for that moment: what it absorbs, less
what it loses to a sky colder than the air:

```
ΔT_surface = [ (1 − ρ − τ) × (1 − e) × E_sun and sky  −  ε × (1 − e) × h_r,air × F × (Ta − T_sky) ] / h
h = 13.66 + storage          (W/m²K; 2 × 13.66 + storage for leaves)
```

- `E_sun and sky`: the light on the surface, as in part 3, and `F` = `(1 + n_z) / 2`;
- `e`: the share of the absorbed sunlight spent evaporating water (0 for dry surfaces);
- `h_r,air` = 4σT³ at the air temperature: about 6 W/m²K;
- `storage` stands in for thermal mass: the lesser of √(kρc·ω) (a deep material) and ρc·thickness·ω (a thin
  sheet), with ω = 2π / 24 h. Water always uses the second.

`T_sky` here is the sky's temperature from `IR`: as in part 5 with parts added, and without dividing by 0.95 in the full balance.

With parts added, `ΔT_warm surfaces` is the sum of `w × ε × ΔT_surface` over the surfaces seen. If that sum is below 0
it is set to 0. The full balance does the same surface by surface instead. Either way, surfaces are at the air temperature at night.

The 13.66 is **not from a source**. It was chosen so that aged asphalt comes out at 24 W/m²K in all, the
figure used for every surface before materials were added. The 24 has no source recorded either (see
[Tracing the unsourced figures](#tracing-the-unsourced-figures)). Under 600 W/m² of sun, and before any loss to the sky, it gives:

| Material | Above the air |
| --- | --- |
| Metal cladding, dark paint | 37 °C |
| Timber cladding | 26 °C |
| Asphalt, aged | 22 °C |
| Concrete, unfinished | 13 °C |
| Render, white | 9 °C |
| Grass | 7 °C |
| Water | 1 °C |

### 5. Cold sky

The full balance has this in `L`. With parts added:

```
ΔT_cold sky = 0.5 × s_long × (T_sky − Ta)  −  Σ w × (1 − ε) × F × (Ta − T_sky)
T_sky = ( IR / (0.95 × σ) )^¼ − 273.15
```

The first term is ladybug-comfort's [5]: half the body faces the sky. `s_long` is the share of the sky
seen. Unlike in part 2, every part of the sky counts the same, canopies let some through and glass lets
none through. The second term is this project's: a surface that emits little long-wave mirrors the cold sky
instead. It is large only for bare metal.

## Worked example

Standing in the open on unfinished concrete, no facing set: air 28 °C, sun 60° up, `DNI` 800, `DHI` 120 and
`IR` 350 W/m². The sky comes out at 10.8 °C.

| Part | In sun, full balance | In sun, parts added | In shade, full balance | In shade, parts added |
| --- | --- | --- | --- | --- |
| Sun on the person | +14.3 | +17.1 | 0 | 0 |
| Skylight | +6.2 | +7.4 | +6.6 | +7.4 |
| Reflected light | +12.5 | +15.0 | +13.4 | +15.0 |
| Warm surfaces | +5.8 | +6.6 | +6.2 | +6.6 |
| Cold sky | −8.9 | −9.5 | −9.5 | −9.5 |
| **MRT** | **57.9 °C** | **64.5 °C** | **44.6 °C** | **47.4 °C** |

In cool sun the difference can go the other way: with 5 °C air, a sun 30° up, `DNI` 500, `DHI` 80 and `IR` 250 W/m², the full
balance gives 27.9 °C and parts added 25.3 °C.

"In shade" is the shade of something very small, so the ground and sky stay the same. Under a real
canopy or beside a building, the other parts change too. `tools/test-utci.js` checks these examples.

## What comes from where

| Part of the method | Source |
| --- | --- |
| Sun, skylight, constants and body tables | SolarCal [2, 3], as coded in jsthermalcomfort [6] |
| Measured diffuse outdoors; with parts added, the cold sky and sky temperature | ladybug-comfort [5] |
| The full balance | The definition of MRT [1], with SolarCal's body constants. The grouping of surfaces is this project's |
| How bright each part of the sky is | Perez all-weather sky [4], with the coefficients in Radiance's gendaymtx |
| Reflected light and warm surfaces from what the person sees | This project |
| Surface temperatures, including the 13.66 and the storage term | This project, from standard heat transfer |
| Conductivity, density, specific heat | ISO 10456 and CIBSE Guide A [7, 8] |
| Reflectance and emissivity | Oke [9], LBNL Heat Island Group; metals from Akbari and Konopacki [10] |
| Canopy transmittance | Konarska et al. [11], see gap 9 |
| Evaporative shares | Bowen ratios in Oke [9] and Grimmond and Oke [12], reduced by judgement |

**Differences from ladybug-comfort** [5], even with parts added: reflected light and warm surfaces depend on what the person sees,
rather than on one ground reflectance and a surface temperature you supply; the skylight uses Perez's sky;
`h_r` is 6, not 6.012; and short-wave is counted whenever the sun is up, not only from 2° up.

## What has been checked

- The three short-wave parts match jsthermalcomfort's `solar_gain` to its 0.1 °C rounding, for 14 cases.
- The cold sky matches ladybug-comfort's formula, worked out by hand, for 5 cases.
- Open ground gives SolarCal's own reflection.
- The full balance gives the air temperature when everything is at the air temperature, the right fourth-power average of half
  ground and half sky, and parts that add up to the total.
- Glass or a canopy before a wall shows the same sky as the wall alone, and a glass roof in the open the same as before.
- The sky view weights match exact answers for simple shapes (`tools/test-skyview.js`).

**Not checked:** the whole MRT against measurements, or against another outdoor model such as SOLWEIG [13].
The reflected light, warm surfaces and surface temperatures have only been checked for being
consistent and plausible.

For scale, Middel and Krayenhoff [14] measured MRT in extreme heat in Arizona. Trees lowered it by up
to 33.4 °C in the afternoon, and raised it by up to 5 °C after sunset. The viewer can't show that second effect (gap 2).

### Tracing the unsourced figures

Three figures had no source. The git history shows all three arriving together on 28 October 2026 (commit `62a54ef`),
in a placeholder for sun-warmed ground written with Claude. Nothing in that commit, the issues or the past
chats searched says where they came from, so the original source can't be shown. This is what published work says about each:

| Figure | What we found | Verdict |
| --- | --- | --- |
| Sunlit paving 20–30 °C hotter | It first read "hotter than **shaded paving**". On 15 November (commit `c8b099a`) it became "above **the air**, as measured", with no measurement behind the change. Measured above the air: 15–30 °C at the daily peak in Davis, California, with asphalt hottest [16] | About right, slightly narrow. "As measured" was not justified |
| Sun and shade 18–30 °C apart in MRT | The code comment in the same commit said 20–30 °C. Measured averages in Pécs, Hungary: 18.2 °C under a sparse tree, 21.4 °C under dense trees, about 27 °C under high sun sails (up to 31 °C), but 11.4 °C under a low sail [17]. In Arizona, up to 33.4 °C under trees [14] | Supported, as a typical range and not a limit |
| 24 W/m²K from surfaces to the air | Close to the usual figure in building heat loss: an external surface resistance of 0.04 m²K/W [18], which is 25 W/m²K. We think it is a rounded version of that, but can't show it | Plausible for a light wind. Not a value for paving in particular |

With the materials as they are now, aged asphalt comes out 30–35 °C above the air in strong summer sun and concrete
paving 19–22 °C, before any loss to the sky. That is at or a little above the top of the Davis range for asphalt.

## Accepted limitation: one layer of glass

Decided on 24 December 2026: this is acceptable for what the tool is for, and there is no plan to change it.

Where the person looks through more than one see-through object, only the nearest counts. The sky seen through two panes, or
through a window with a tree behind it, is cut by the first one alone. In practice this matters for buildings modelled without
an inside:

- an **empty glass box** lets 77% of the sky's light through from one side to the other;
- so does **one solid block with a glass material**, such as a massing model on a glass layer.

Beside such a building, the person gets too much skylight. To avoid it, give the building floors or inner walls, or give a
massing block a material that isn't see-through. The sun on the person is not affected: its ray is cut by every
see-through object it crosses, once for each.

## Known gaps

Roughly in order of how much they matter. The sizes given are our own estimates from the formulas, not measurements.

### In the physics

1. **Fixed in the full balance (#30): the parts were added in straight lines.** Radiation goes with the fourth power of
   temperature. This still applies with **Parts added**, by about 6 °C in the worked example. Surface temperatures (part 4)
   still use a straight-line loss to the air in both methods.
2. **No memory of earlier hours** (#28). Paving that stays hot into the evening, walls that peak after the sun has
   left them, and surfaces cooler than the air on a clear night are all missing. Evening MRT near heavy
   sunlit materials will read low. The storage term lowers the peak, but doesn't delay it.
3. **Surface temperatures ignore the wind.** `h` is the same in calm and in a gale, and its value was
   chosen, not sourced (part 4). There is also no heat flow from inside buildings.
4. **Light is reflected once.** Surfaces are not lit by each other, so pale courtyards and narrow streets
   miss some light.
5. **Skylight on surfaces ignores what is in the way.** It goes by tilt alone, so ground under a canopy or in a
   narrow street is given too much skylight. That raises its reflected light and warmth. It is also
   given too much loss to the sky, which works the other way.
6. **No mirror-like reflections** (#29). Sun off a glazed façade is spread evenly in all directions.
7. **The sky's long-wave is even all over.** Real skies send more from near the horizon. In SOLWEIG,
   allowing for this raised MRT by up to 1.5 °C in open places [15].
8. **With parts added, the sky temperature is divided by the body's emissivity**, following ladybug-comfort (the full balance doesn't). That makes the sky about
   3.6 °C warmer in the worked example than reading `IR` as a perfect emitter would, and the MRT about 1.8 °C higher.

### In the materials and geometry

9. **Trees don't follow the seasons, and their transmittance rests on few trees** ([#32](https://github.com/jramsden271/rhino3d_webgpu_viewer/issues/32)).
    The library lets 3% of the sun through a deciduous tree in leaf, 49% through a bare one and 5% through a conifer. Bare
    trees are a material to choose by hand, **Tree canopy, bare**: nothing goes by the date. The values are from Konarska
    et al. [11], who measured, on clear days in Gothenburg:

    | Tree | Direct sun, in leaf | Direct sun, bare | All light, in leaf | All light, bare |
    | --- | --- | --- | --- | --- |
    | Horse chestnut | 1.7% | 51.9% | 9.8% | 57.4% |
    | Small-leaved lime | 1.3% | 50.8% | 8.4% | 54.2% |
    | Silver birch | 3.6% | 51.1% | 14.5% | 59.0% |
    | Cherry | 5.3% | 40.2% | 13.9% | 48.0% |
    | Black pine | 5.1% | – | 12.2% | – |

    The deciduous values are the averages of the four trees' direct figures; the conifer's rests on the one pine. The
    figures for all light include skylight coming in round the crown, which the viewer works out separately. SOLWEIG uses 3%
    for trees in leaf [19]. An older table gives more, such as 7–22% for lime in summer and 46–70% in winter, without saying
    which light it means [20]. Until 24 December 2026 the library used 10% in leaf. In the shade of the tree in
    `glass-test.3dm`, on a sunny July day (made-up weather), going to 3% lowered the MRT from 41.0 to 39.5 °C and the UTCI from 26.1 to 25.7 °C.
    The bare canopy's reflectance (10%) and emissivity (0.95) are assumed, not measured.
10. **Only one layer of glass or canopy counts**: accepted, see [above](#accepted-limitation-one-layer-of-glass). Windows with
    something behind them no longer count as sky (#31).
11. **One point stands for the whole body.** Someone with only their head and shoulders in sun is either in sun or in shade.
12. **Materials are typical values by layer**, not measurements. Colour, age, dirt and wetness all change them,
    and the default is unfinished concrete.
13. **Glass has one reflectance and transmittance**, whatever the angle of the sun.

### In the inputs

14. **SolarCal was made for indoors** [2]. Using it outdoors follows ladybug-comfort. Its 0.7 absorptivity is for
    average skin and medium clothing; dark or pale clothes differ.
15. **The weather file describes an open site.** Its air temperature is used everywhere, with no urban heat
    island and no cooling near trees or water.
16. **Hourly averages.** Brief sun and cloud are averaged out, unless simulated clouds are on.

### In the evidence

17. **The surface heat loss of 24 W/m²K, and so the 13.66, still has no source.** The two temperature ranges that also
    lacked one now have measurements to compare with (see above).
18. **The material values have not been checked line by line** against the references. The code names a source for
    each material, not a page or table for each number.

## Worth doing next

1. Trees that follow the season by themselves (gap 9).
2. Compare a few simple cases with SOLWEIG or published six-direction measurements.
3. Surfaces with memory (#28), which also removes the need for the 13.66.

## References

What was looked at for this document is marked: **(a)** the source's own text, documentation or code;
**(b)** its abstract or publication details only; **(c)** not looked at: it is the source named in the code.

1. Brown, R. D. (2019). Correcting the error in measuring radiation received by a person: introducing
   cylindrical radiometers. *Sensors* 19(23), 5085. <https://doi.org/10.3390/s19235085> **(a)** The definition above is reworded from it.
2. Arens, E., Hoyt, T., Zhou, X., Huang, L., Zhang, H. and Schiavon, S. (2015). Modeling the comfort effects of
   short-wave solar radiation indoors. *Building and Environment* 88, 3–9. <https://doi.org/10.1016/j.buildenv.2014.09.004> **(b)**
3. ANSI/ASHRAE Standard 55, *Thermal Environmental Conditions for Human Occupancy*, Appendix C. **(c)**
4. Perez, R., Seals, R. and Michalsky, J. (1993). All-weather model for sky luminance distribution: preliminary
   configuration and validation. *Solar Energy* 50(3), 235–245. **(b)**
5. Ladybug Tools, `ladybug_comfort.solarcal`. <https://www.ladybug.tools/ladybug-comfort/docs/ladybug_comfort.solarcal.html> **(a)**
6. Tartarini, F., jsthermalcomfort 1.4.0, `solar_gain`. <https://github.com/FedericoTartarini/jsthermalcomfort> **(a)**
7. ISO 10456:2007, *Building materials and products: hygrothermal properties*. **(c)**
8. CIBSE Guide A, *Environmental design*. **(c)**
9. Oke, T. R. (1987). *Boundary Layer Climates*, 2nd edition. **(c)**
10. Akbari, H. and Konopacki, S. J. (1998). The impact of reflectivity and emissivity of roofs on building cooling and
    heating energy use. *Thermal Performance of the Exterior Envelopes of Buildings VII*, ASHRAE.
    <https://web.ornl.gov/sci/buildings/conf-archive/1998%20B7%20papers/003_Akbari.pdf> **(b)**
11. Konarska, J., Lindberg, F., Larsson, A., Thorsson, S. and Holmer, B. (2014). Transmissivity of solar radiation
    through crowns of single urban trees: application for outdoor thermal comfort modelling. *Theoretical and Applied Climatology* 117, 363–376. The table was read in the
    authors' summary in *Urban Climate News* 46 (December 2012), <https://urban-climate.org/wp-content/uploads/2023/02/IAUC046.pdf> **(a)**;
    the journal paper itself, only as an abstract **(b)**
12. Grimmond, C. S. B. and Oke, T. R. (1995). Comparison of heat fluxes from summertime observations in the
    suburbs of four North American cities. **(b)** The code says only "Grimmond and Oke", so this paper is a likely match, not a certain one.
13. Lindberg, F., Holmer, B. and Thorsson, S. (2008). SOLWEIG 1.0: modelling spatial variations of 3D radiant fluxes and
    mean radiant temperature in complex urban settings. *International Journal of Biometeorology* 52(7).
    <https://doi.org/10.1007/s00484-008-0162-7> **(b)** Not used in the method.
14. Middel, A. and Krayenhoff, E. S. (2019). Micrometeorological determinants of pedestrian thermal exposure during
    record-breaking heat in Tempe, Arizona: introducing the MaRTy observational platform. *Science of the Total Environment* 687, 137–151.
    <https://doi.org/10.1016/j.scitotenv.2019.06.085> **(a)** Not used in the method.
15. Wallenberg, N., Holmer, B., Lindberg, F. and Rayner, D. (2023). An anisotropic parameterization scheme for longwave
    irradiance and its impact on radiant load in urban outdoor settings. *International Journal of Biometeorology* 67, 633–647.
    <https://doi.org/10.1007/s00484-023-02441-3> **(a)** Not used in the method.
16. Li, H. (2012). *Evaluation of Cool Pavement Strategies for Heat Island Mitigation*. Research report UCD-ITS-RR-12-33,
    Institute of Transportation Studies, University of California, Davis. <https://escholarship.org/uc/item/6mr4k9t1> **(b)** Seen in extracts only,
    not the full measurement chapter. Not used in the method.
17. Kántor, N., Chen, L. and Gál, C. V. (2018). Human-biometeorological significance of shading in urban public spaces:
    summertime measurements in Pécs, Hungary. *Landscape and Urban Planning* 170, 241–255.
    <https://doi.org/10.1016/j.landurbplan.2017.09.030> **(a)** Not used in the method.
18. ISO 6946, *Building components and building elements: thermal resistance and thermal transmittance*. **(c)** The 0.04 was seen
    on a manufacturer's page, not in the standard.
19. UMEP manual, *Outdoor Thermal Comfort: SOLWEIG*. <https://umep-docs.readthedocs.io/en/latest/processor/Outdoor%20Thermal%20Comfort%20SOLWEIG.html> **(a)** Not used in the method.
20. Erell et al. (2011), as tabulated in a doctoral dissertation on tree shading in Szeged, University of Szeged.
    <https://doktori.bibl.u-szeged.hu/id/eprint/4212/1/PDF%20(disszert%C3%A1ci%C3%B3).pdf> **(b)** Read in the dissertation, not the original. Not used in the method.

## Where it is in the code

| What | Where |
| --- | --- |
| Putting the parts together | `comfortFor` in `src/main.js` |
| The full balance (`radiantBalance`), SolarCal, sky temperature, surface response, reflected light and warmth | `src/utci.js` |
| What the person sees, and the sums over it | `src/skyview.js` |
| The ray to the sun | `sunRay` in `src/main.js` |
| Which surfaces are in sun | `surroundingsLit` in `src/renderer.js` |
| Perez's sky | `perezSky` in `src/exposure.js` |
| Materials | `src/energymaterials.js` |
