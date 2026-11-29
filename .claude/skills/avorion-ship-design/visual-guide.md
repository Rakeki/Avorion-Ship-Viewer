# What a good-looking Avorion ship is

Distilled from 27 workshop ships the user picked as "visually good" (Steam workshop ids 1866858993, 3783683413,
3794509916, 3794513018, 3797443587, 3800827788, 3802647713, 3815403070, 3838897518, 1832801316, 1925792374,
3154490542, 3271551631, 3325435839, 3332136837, 3353846708, 3369987331, 3390911072, 3398402815, 3430931882,
3469040003, 3561797281, 3651581441, 3712559857, 3785427915, 2882842399 and 3366848451, under
`Steam\steamapps\workshop\content\445220\<id>\design.xml`). They were rendered as contact sheets in the viewer and
measured block by block. Numbers are medians across the set unless a range is given. Use this alongside the "Looks"
rules in SKILL.md: those are the user's direct feedback and win where the two disagree.

## 1. Silhouette

- **Long and low.** Every ship is longest along Z. Length:width is about **3:1** (1.6-4.0), width:height about
  **2:1**. A flat, wide-ish slab reads as a warship; a cube or a tall ship doesn't. The one exception (3561797281)
  is a compact fighter with long swept spikes that stretch its outline anyway.
- **Mirror everything across X.** About 92% of blocks have an exact mirror twin. The rest are small details, and the
  ship still looks symmetric. Never break left/right symmetry for interest; get it from the profile instead.
- **User rule: no pointed fronts.** The reference set has spear tips, but the user rejected them on our ships ("a
  pointy front doesn't look good"). End the hull in a blunt bow: a short taper to a flat, chamfered nose face.
- **The plan view (from above) is a coffin shape.** It starts narrower at the front (a blunt bow, or twin
  prongs as in 3390911072, 3712559857 and 3369987331, ending blunt). It widens to its maximum about 55-75% of the way
  back, then pulls in slightly at the stern around the engines. The widest part is never at the nose.
- **The side profile is tiered.** It is a long low hull slab with a raised superstructure or "bridge" block in the
  middle or rear third, often a hanging keel or fin underneath, and a tall stern. Height changes in steps along the
  spine, not as one smooth ramp.
- **Secondary masses make the shape.** Most ships have paired side pods, nacelles, sponsons, wings or cylinders
  (1866858993, 1925792374, 1832801316, 3366848451, 3353846708) set towards the rear and attached along their length.
  Use one or two pairs, not a scatter.
- **Rhythm through repetition.** Ribs, slats, armour bands, rows of identical pods or lights repeat at even spacing
  along the length (1866858993 ribbed body, 3785427915 slats, 3353846708 six round pods). Three to six repeats of
  one module reads as designed; one-offs read as random.

## 2. Detail: shape first, then a few deliberate touches

**User rule (Nov 2026): no surface plating.** "The beauty of a design is the shape and minor details, putting plates
over everything is not detail." An earlier pass tiled every face with thin panels (first stepped in random heights,
then flush); the user rejected both. Never lay plates, panels or greebles over the hull to raise the block count.
The reference ships' high block counts (1,300-100k) come from their builders sculpting the *shape* in small pieces,
not from a texture layer. Copy the shape and the touches, not the count.

- **The silhouette carries the design.** Arrowhead plan, tiered profile, pods, prongs, wings, keel (section 1). Spend
  effort here: proportions, where masses meet, how the prow narrows.
- **Slopes are trim, not structure.** About 43% of the reference ships' blocks are edge or corner shapes, but they hold
  only about 3% of the volume. Chamfer exposed edges with wedges and leave the big masses square. One giant wedge on
  its own looks cheap.
- **Minor details, each with a purpose:** accent bands painted onto the hull blocks themselves (split the block at
  the band, `banded()` in `designs/lib/skin.mjs`), engine rings, a coloured nose tip, wingtips, a canopy, dashed
  running lights and window rows (`makeLights()`). A handful of these on a clean hull reads as designed.
- **Calm areas next to detailed areas.** Leave big surfaces plain; put the touches at edges, joints, the bridge and the
  engines.
- **Systems stay hidden.** Systems make up about 40% of volume and armour about 19%, and framework is used as a few %
  of internal scaffolding. Nothing functional shows as a plain box on the outside, which matches the user's rule.

## 3. Paint

Count only the visible skin (hull, armour, framework and shaped trim). Interior system colours don't matter.

- **One dominant base colour on 40-60% of the skin.** The top 3 colours cover 70-95% and the top 5 cover 80-100%.
  About 9-17 skin colours in total, mostly near-shades of the base.
- **Two families work:**
  - *Dark ships* (most of the set) use a gunmetal base `464646` or `696969`, near-black trim `1e1e1e` or `141414`, a
    mid tone such as `80806c` (khaki) or `68838b` / `747b74` (slate), and one saturated accent.
  - *Light ships* (1866858993, 1925792374) use a white base `f5f5f5` or `fffafa` at about 55-60%, black trim at
    20-30%, and an accent of about 5%.
- **Exactly one saturated accent, at 3-15% of the skin:** orange `ff4500` / `ee7600`, red `cd0000`, blue `104e8b` /
  `009acd`, or green `008b00`. Two accents only appear when one is a tiny light colour. Put the accent on stripes,
  bands, the prow tip, engine rings or the edges of pods, never on random blocks.
- **Accent as stripes:** a stripe runs along the length, or bands go around the hull at the rhythm points.
  3332136837 (orange and white bands) and 3366848451 (blue body with white racing bars) both use this.

## 4. Lights, glow and glass

- **Small amounts, placed with intent:** glow and holo blocks are well under 1% of volume.
- **Running lights:** use a dashed line of small orange or red glow blocks along the spine or the hull sides,
  evenly spaced (3369987331, 3430931882, 3390911072).
- **Windows and panels:** use a few larger cyan or blue glow or holo panels set into the top deck or sides (3271551631
  has three cyan panels down the spine, and 3815403070 has a cyan side window).
- **Engines:** cluster them in the stern block, recessed, with glow or an accent ring at the nozzles. Round nacelles
  with red rings (1832801316) or rows of cyan exhaust dots (1925792374) read as engines from every angle.
- **Glass is barely used.** Leave it out unless the brief wants a canopy.

## 5. Applying it in `designs/<name>.mjs`

Keep the cost and power workflow in SKILL.md. Change how the outside is built:

1. **Shape the outline first:** a coffin plan with a blunt bow, a tiered profile and one or two pairs of rear pods, mirrored. The
   length:width:height should be about 6:2:1. Check it on the contact sheet before adding any detail.
2. **Inner masses stay big boxes** (systems, armour shell): the tuner still sizes these.
3. **Trim pass:** chamfer the outer corners with edge wedges. No plating over faces (user rule, section 2).
4. **Rhythm pass:** repeat 3-6 bands or modules along the length at even spacing.
5. **Paint pass:**
   - Use the base colour on the hull, armour and pods.
   - Use dark trim on recesses, the keel and the engines.
   - Use the accent on one band system (painted onto the structure with `banded()`), the bow's top chamfer, wingtips and
     the engine rings.
   - Aim for 40-60 / 20-30 / 3-15 percent coverage for base / trim / accent.
6. **Light pass:** dashed running lights along the sides, a window row on the bridge or spine, a strip along each pod,
   and glow at the engine nozzles (`makeLights()`).
7. Re-run the tuner and look at the contact sheet again.

## 6. Block ids seen in these ships

These came from the engine's per-id volumes. They are now drawn correctly in the viewer through `src/shapes.js`.

- **Armour shapes:**
  - 110 and 111: twisted corner armour.
  - 113: flat corner armour.
- **Smart shapes:** 114-120 are the smart hull edge and corner shapes.
- **Glow and glass shapes:** 155-157 (glow) and 175-177 (glass) are the twisted and flat corners.
- **Holograms:** 190-194 are hologram cube, edge and corners.
- **Patterned hull and armour families:** each starts at **122, 210, 220, 230 (armour), 240, 250 … 310** and runs
  cube, edge, corner 1, corner 2, corner 3, flat corner, twisted corner 1, twisted corner 2.
  - They are the game's alternate textures (alternate pattern, vivid colours, white or dark stripes).
  - Good builders use them heavily: the 240 family is very common in this set.
  - `src/costs.js` and `src/shipstats.js` already have rates for them.
  - The flat/twisted order within each family follows the game's block list, but nobody has checked it in game.
- **Solar panels (60) as hidden layers:** several builds use solar panels as huge hidden layers. That is a
  builder's trick for energy and colour-coding, not something to copy.
