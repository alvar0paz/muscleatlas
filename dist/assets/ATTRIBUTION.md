# Attribution

Écorché is a derivative work of two anatomical datasets. This file gives their credits, their licence notices and the changes made to them, as their licences require.

## Sources

### BodyParts3D

- **Credit:** BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution 4.0 International.
- **Site:** https://dbarchive.biosciencedbc.jp/en/bodyparts3d/
- **Licence page:** https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html
- **Files used:** `isa_BP3D_4.0_obj_99.zip` (version 4.0, "is-a" tree, OBJ, full resolution), sha256 `40665852c49f218326590e204db91064a1ecfc3c6f8cbd7bbbcaac62c7cd409e`.
- **Licence history:** the OBJ files in this archive still carry the notice "Creative Commons Attribution-Share Alike 2.1 Japan" in their headers. The Database Center for Life Science now publishes BodyParts3D under CC BY 4.0. Releasing this derivative under CC BY-SA 4.0 meets the conditions of both licences: CC BY-SA 2.1 Japan allows adaptations under a later version with the same licence elements.

### Z-Anatomy

- **Credit:** Z-Anatomy, the libre 3D atlas of anatomy, by Gauthier Kervyn, licensed under CC BY-SA 4.0. Z-Anatomy is itself built on BodyParts3D.
- **Site:** https://www.z-anatomy.com/
- **Source:** https://github.com/Z-Anatomy/The-blend
- **Structures used:** latissimus dorsi, rectus abdominis, internal oblique, transversus abdominis, quadratus lumborum, multifidus (cervicis, thoracis, lumborum), rotatores, posterior layer of the thoracolumbar fascia. From the head: temporalis, masseter (superficial and deep parts), medial and lateral pterygoids, frontalis, orbicularis oculi (orbital and palpebral parts), orbicularis oris, zygomaticus major and minor, levator labii superioris, depressor labii inferioris, depressor anguli oris, risorius, mentalis, procerus, nasalis, corrugator supercilii. Left and right of each.

### BodyExplorer

The Z-Anatomy meshes were taken from the glTF export published by the BodyExplorer project (Johan Bellander, https://github.com/JohanBellander/BodyExplorer, commit `7d04bf3c4de2bd9cb234dd51d7e6857c099afafd`): `public/anatomy.glb` and `public/mesh_mapping.json`. BodyExplorer's code is MIT-licensed. The mesh data in it keeps the Z-Anatomy and BodyParts3D licences above. No BodyExplorer code is included here.

## Changes made to the source data

The model in `model/` differs from the sources in these ways. [`tools/`](tools/README.md) reproduces them all from the original files.

1. **Selection.** About 575 BodyParts3D meshes are kept: bones, cartilages, teeth, sclera and cornea, and skeletal muscles. Vessels, nerves, organs, ligaments and skin are dropped. The Z-Anatomy structures listed above are added.
2. **Coordinates.** The data is converted from millimetres in the BodyParts3D frame to metres, Y up, the figure facing +Z, soles on y = 0.
3. **Simplification.** Triangle counts are reduced with meshoptimizer, under a geometric error budget per structure. Duplicate vertices are welded.
4. **Layering.** Where Z-Anatomy and BodyParts3D overlap, the Z-Anatomy surface is displaced so that it lies on the correct side of its neighbour: trapezius over latissimus dorsi, latissimus dorsi over erector spinae and serratus posterior inferior, the external oblique's sheath over rectus abdominis, and deep muscles under what covers them. Overlaps of up to 4 mm inside BodyParts3D are also resolved. Displacements are smoothed over each surface.
5. **Symmetry.** The muscles are clipped at the midline. The right side is replaced by the mirror image of the left.
6. **Remeshing.** The external oblique and serratus anterior, made of overlapping fibre bundles, are replaced by a single surface rebuilt from a distance field, within about 1 mm of the original.
7. **Orientation.** Z-Anatomy meshes, wound inside out in the source, are rewound to face outward.
8. **Attributes.** Vertex normals are recomputed. Vertex colours encode a tissue tint (bone, cartilage, muscle, tendon) and baked ambient occlusion. Positions are quantized to 0.1 mm and normals to 8 bits.
9. **Names and metadata.** Each structure keeps its English name and, for BodyParts3D, its FMA concept ID. Its layer, side and source dataset are added. When one structure has two meshes, the second gets a "(2)" suffix.

## Licence of this work

- Model files (`model/ecorche.glb`, `model/ecorche.meshopt.glb`, `model/ecorche.structures.json`, `docs/preview.jpg`): **CC BY-SA 4.0**, full text in [LICENSES/CC-BY-SA-4.0.txt](LICENSES/CC-BY-SA-4.0.txt).
- Code (`index.html`, `tools/`): **MIT**, full text in [LICENSES/MIT.txt](LICENSES/MIT.txt).

There is no warranty for either. This is not a medical device and must not be used for diagnosis or treatment.

## Muscle Atlas adaptation (2026-10-19)

The bundled `ecorche.glb` is unchanged from https://charleeh.github.io/ecorche/model/ecorche.glb. Muscle Atlas displays `body.glb`, which is derived from it with these changes:

1. **Simplification.** Each structure is simplified with meshoptimizer to within about 1.25 mm of the source surface (about 0.9 mm on selected broad, visible muscle contours), and the result is quantized and meshopt-compressed.
2. **Replaced structures.** The skull, facial muscles, eyes and teeth are replaced by a smooth head: the outer envelope of those structures, measured radially and relaxed with less smoothing over the facial contours, then simplified within about 0.44 mm. The bones and intrinsic muscles of the hands and feet, and the ends of the forearm and leg tendons inside them, are replaced by smooth shells lying a few millimetres outside those structures. In all, 260 of the 634 structures are covered by these shells.
3. **Cutaway.** An anterior cutaway in the external/internal oblique and transversus abdominis aponeurotic covering exposes the rectus abdominis.
4. **Attributes.** Vertex colours are re-encoded as softened ambient occlusion and a muscle-to-tendon blend, rendered with muted red muscle tissue and ivory connective tissue instead of the source tints. Blended skinning weights for an illustrative exercise rig are added, structures are merged into exercise regions, and low-poly picking meshes are added.
5. **Scale.** Coordinates are doubled to the app's units.

`../anatomy.js` adds the rig and selection highlighting at runtime. These modifications, `body.glb`, the resulting deformed meshes and `../anatomy.js` are made available under CC BY-SA 4.0. The skinning is an educational approximation, not a biomechanical simulation. The bake script is `tools/build-body.mjs` in the Muscle Atlas source.

Full source and original notices: https://github.com/Charleeh/ecorche

License: https://creativecommons.org/licenses/by-sa/4.0/

### Tissue rendering refinement

The runtime material adds illustrative, region-directed procedural fibers anchored to the resting surface and carried through skinning, clearer connective-tissue contrast, and stronger shading between structures. These fibers are a visual approximation, not measured individual fascicle directions. The baked geometry, face, skinning, and picking meshes are unchanged. No image textures are added.

### Detailed whole-body study (2026-12-07)

[body-study.glb](body-study.glb) and its [renderer](../anatomy-study.js) are generated and maintained alongside the baseline. The bake script is `tools/build-body-study.mjs`. The detailed study derives from the same licensed Écorché source. It includes all 634
named source structures, with the existing anterior abdominal cutaway. It displays the
source skull, facial muscles, sclerae, corneas, teeth, wrist and hand bones, ankle and
foot bones, and intrinsic muscles of the hands and feet. The source has no skin layer.
Corneal tint illustrates the iris and pupil. These are surface details, without
separate iris or pupil meshes.

The study simplifies the source under a tighter error tolerance in the head, hands and
feet, preserves the source normals and baked shading, and packs the surfaces into shared
tissue and exercise groups. Muscle meshes carry local coordinates for illustrative
fiber shading. Most orientations follow each structure's principal axes. Muscles
around the lips and eyes use elliptical coordinates. These orientations approximate
visible texture. Distal forearm vertices blend onto the hand as they cross the wrist.
The derived study model and its rendering adaptation retain CC BY-SA 4.0.

The updated study bake preserves surface normals and tissue masks during simplification and encodes positions at 16-bit precision. Its renderer uses the baked occlusion for indirect light, illustrative directional reflections along fibers and a clear corneal reflection. Both comparison panels use the same generated studio environment.

### Facial study

[The facial comparison](../compare/face/) uses the frozen [v10 reference model](body-study-v10.glb) and its [original study materials](../compare/face/previous-materials.js) in the left pane. The revised model includes a paired fit of each cornea and sclera to the source lid opening, newly modeled lid margins, a fitted upper oral contour and region-specific fiber and iris textures. The oral refinement removes the artificial caps where the paired source meshes met at the centerline and joins the upper and lower muscle surfaces separately. The model adaptation retains CC BY-SA 4.0. Fiber trajectories and iris markings are illustrative. The eye and eyelid geometry was fitted to this digital specimen.

Histological sections and dissections informed the direction of the facial fibers and lid margins. [Human eyelid margins](https://pmc.ncbi.nlm.nih.gov/articles/PMC3077527/) · [Upper-lip musculature](https://pmc.ncbi.nlm.nih.gov/articles/PMC1231826/) · [Frontalis dissection](https://pmc.ncbi.nlm.nih.gov/articles/PMC8932476/)

The iris texture was authored from features described in human-eye imaging. [Iris surface patterns](https://pmc.ncbi.nlm.nih.gov/articles/PMC4736923/)

### Hand study

The [hand comparison](../compare/hand/) shows the previous and revised left hands under matched lighting. Both hands in the revised model include new A2 and A4 pulley surfaces on the index, middle, ring and little fingers. Each arch is fitted to cross-sections of the specimen's phalanx and flexor tendons. Published dissections informed the placement, relative widths and outlines. The reconstructed bands are authored additions to the licensed Écorché model. [Pulley shape and variation](https://doi.org/10.1111/joa.14031) · [Flexor tendon and pulley landmarks](https://pubmed.ncbi.nlm.nih.gov/22365712/)

The renderer distinguishes the tendinous extensions of named forearm muscles, the palmar aponeurosis and the intrinsic hand muscles. Fibers along the finger tendons and across the pulleys illustrate their different orientations. The hand model and rendering adaptation retain CC BY-SA 4.0. [Palmar aponeurosis dissection](https://pubmed.ncbi.nlm.nih.gov/19208432/) · [Transverse carpal ligament fiber measurements](https://pmc.ncbi.nlm.nih.gov/articles/PMC3324312/)

### Foot study

The [foot comparison](../compare/foot/) pairs the previous left foot with the revised foot under matched cameras and lighting. Both feet in the whole-body model receive the refinements. The central plantar aponeurosis is an authored reconstruction fitted to the heel, underlying plantar tissues and the five toe bases. Its relative widths and thicknesses are informed by dissection. The surface material follows the fascia’s predominantly heel-to-toe fiber direction. [Measurements of the plantar aponeurosis](https://doi.org/10.1371/journal.pone.0084347) · [Plantar fascia histology](https://doi.org/10.1111/joa.12111)

The superior extensor retinaculum is fitted across the anterior ankle between the tibia and fibula, over the extensor tendons. The muscle-to-tendon transitions use cross-sections of the named source meshes. A subtle twist in the Achilles fiber pattern illustrates variation observed in human tendons. The new surfaces and their materials are adaptations of the licensed Écorché model and retain CC BY-SA 4.0. [Ankle retinacula on MRI and dissection](https://pubmed.ncbi.nlm.nih.gov/17377003/) · [Achilles fascicle orientation](https://pubmed.ncbi.nlm.nih.gov/25557958/)

### Big toe joint study

The [big toe comparison](../compare/forefoot/) preserves the v14 foot as the reference on the left. The first metatarsal and adjacent soft tissues in v14 overlap beneath the joint. The revised foot uses the first metatarsal, both big-toe phalanges and the medial and lateral sesamoids from Z-Anatomy's Blender model. We registered the same reference to five surrounding bones on each side. We restored the two short flexor heads and the two adductor heads, and joined the distal long flexor and abductor to the existing muscles in the midfoot. The v15 foot omitted the source ligament because its medial attachment missed the sesamoid.

We added one interpolation step to smooth the bony silhouettes, limiting each new edge midpoint to 0.14 mm from the source edge. We adjusted the opposing articular regions locally to resolve surface overlap at the sesamoids and between the toe phalanges. The source supplies the cartilage outlines. The smoother articular finish and fine cortical grain are illustrative materials. The golden highlight is an optional viewer overlay.

The feet are adaptations of a digital anatomical reference. Their contact surfaces and muscle attachments reflect the registration between models. [Source Blender archive, pinned revision](https://github.com/Z-Anatomy/Models-of-human-anatomy/blob/3b68a3db0d795deefefc3bbf1e4b5d257717e63e/Z-Anatomy.zip) · [MRI and histology of the first metatarsophalangeal joint](https://pmc.ncbi.nlm.nih.gov/articles/PMC8543817/)

BodyParts3D - The Database Center for Life Science - CC-BY-SA 2.1 Japan. Z-Anatomy - The libre 3D atlas of anatomy - CC-BY-SA 4.0. The adapted geometry, materials and comparison renders are available under CC BY-SA 4.0. [Original notices](https://github.com/Z-Anatomy/Models-of-human-anatomy/blob/3b68a3db0d795deefefc3bbf1e4b5d257717e63e/License.txt) · [Adaptation licence](https://creativecommons.org/licenses/by-sa/4.0/)


### Intersesamoid ligament study

The [ligament comparison](../compare/sesamoid-ligament/) shows the archived v15 foot on the left and the v16 reconstruction on the right. Fiacco and colleagues exposed the band between the two sesamoids from the plantar side. Wang and colleagues identified its position over the flexor hallucis longus tendon in corresponding gross sections, MRI and histology. Their work also shows that the ligament’s collagen fibers interweave with the central plantar plate. [Plantar dissection, Figure 1](https://pmc.ncbi.nlm.nih.gov/articles/PMC5752227/figure/FIG1/) · [Coronal section, MRI and histology, Figure 7](https://link.springer.com/article/10.1186/s13018-021-02795-7/figures/7) · [Sagittal section and fiber continuity, Figure 2](https://link.springer.com/article/10.1186/s13018-021-02795-7/figures/2)

Muscle Atlas modeled a band for each foot from sections through its two sesamoids, first metatarsal and toe flexors. Each end follows the facing cortex below the bone's articular facet. The long flexor passes beneath the free span. The exact footprint contours are fitted to the digital anatomy. The directional surface texture illustrates the collagen bundles, and the optional gold highlight identifies the ligament. The new mesh, materials and renders retain the atlas adaptation's [CC BY-SA 4.0 licence](https://creativecommons.org/licenses/by-sa/4.0/).

### Chest and shoulder fiber study

The synchronized comparison shows the v16 regional model alongside the v17 adaptation. The shape and attachment landmarks come from the named Écorché meshes on both sides. The pectoral fiber fields distinguish the descending clavicular portion, the sternocostal fan and the ascending abdominal portion. The humeral transition is shorter in the clavicular portion. Dissection photographs and specimen measurements guided the reconstructed paths and attachment shading. [Fung et al., digitized pectoralis major dissections](https://pubmed.ncbi.nlm.nih.gov/19291757/) · [Haładaj et al., Figures 1 and 3](https://doi.org/10.1155/2019/6212039) · [Huang et al., pectoralis major tendon](https://pubmed.ncbi.nlm.nih.gov/32169467/)

The deltoid fiber fields follow the clavicular, acromial and spinal surfaces and their attachment markings. The changing angles over the acromial portion illustrate fibers meeting interdigitating internal tendons. Their precise paths and the fine surface grain are artistic reconstructions. Both versions share the same studio lights in the comparison. [Sakoma et al., Figure 3](https://doi.org/10.1111/j.1469-7580.2010.01325.x) · [Leijnse et al., dissections of deltoid origin and end tendons](https://doi.org/10.1111/j.1469-7580.2008.01000.x)

BodyParts3D – The Database Center for Life Science. Z-Anatomy – The libre 3D atlas of anatomy. The geometry, materials and comparison renders retain the atlas adaptation's [CC BY-SA 4.0 licence](https://creativecommons.org/licenses/by-sa/4.0/).

### Thigh and calf fiber study

The [360° thigh and calf comparison](../compare/thighs-calves/) pairs the v17 anatomy with the v18 revision. Muscle Atlas fitted fiber fields to 15 named thigh and four calf muscles on each side of the Écorché model. The anterior thigh combines a paired fiber arrangement near the central rectus femoris tendon with a more oblique grain in vastus medialis toward the knee. The medial thigh follows the different paths of the adductors, gracilis and sartorius. [Rectus femoris dissection](https://doi.org/10.1177/036354659502300421) · [Vastus medialis dissections](https://pmc.ncbi.nlm.nih.gov/articles/PMC5713709/) · [Adductor magnus dissection](https://doi.org/10.1111/j.1600-0838.2012.01466.x)

Takeda and colleagues isolated the four hamstrings and photographed their superficial and deep surfaces. Their specimens guided the broad distal sheet on the long head of biceps femoris, the opposite-facing sheets on semimembranosus and the long cordlike distal tendon on semitendinosus. [Hamstring specimens and longitudinal sections, Figures 1–3](https://doi.org/10.1111/joa.13860)

Each gastrocnemius head has its own fiber chart. The pale transition on its deep surface faces the posterior sheet of the soleus. On the deep face of soleus, fibers angle toward the central septum. The existing calcaneal tendon continues to the heel. Magnification and rotation expose these structures under matching light in both panes. [Gastrocnemius dissections](https://doi.org/10.1159/000146047) · [Gastrocnemius–soleus junction, Figure 1](https://doi.org/10.1002/phy2.147) · [Digitized cadaveric soleus, Figure 2](https://pmc.ncbi.nlm.nih.gov/articles/PMC5910694/#fig-2)

The fiber directions are interpretations of these anatomical references fitted to the atlas meshes. The fine striations, tissue colors and optical properties are artist-authored. BodyParts3D – The Database Center for Life Science. Z-Anatomy – The libre 3D atlas of anatomy. The adapted geometry, materials and comparison renders are distributed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).


## Upper-arm and forearm study (v19)

The two biceps heads have predominantly lengthwise bundles and a deeper collagen-rich margin where they approach the distal tendon. The fiber field turns with the distal twist, and the long head's proximal tendon follows its curved course over the humeral head. The brachialis surface approximates a longitudinal superficial region and a deeper fan within its single source mesh. [Walton et al., distal biceps dissections and 3D reconstruction, figures 3–5](https://pmc.ncbi.nlm.nih.gov/articles/PMC4622363/) · [Leonello et al., cadaveric brachialis study](https://pubmed.ncbi.nlm.nih.gov/17545433/)

The long and lateral heads of the triceps approach a broad, superficial tendinous sheet near the elbow. The medial head remains mostly muscular down to its shorter, deeper insertion. The small anconeus changes from a more transverse proximal grain to a more longitudinal distal grain. [Barco et al., dissection of the triceps insertion, figures 2–3](https://pmc.ncbi.nlm.nih.gov/articles/PMC6340860/) · [Anconeus architecture](https://pmc.ncbi.nlm.nih.gov/articles/PMC9989790/)

Forearm charts distinguish the long fascicles of brachioradialis, the changing fiber angles around the flexor carpi ulnaris tendon, and the curved supinator wrapping the proximal radius. In the deep anterior wrist the pronator quadratus runs across the radius and ulna. The flexor and extensor tendons have lengthwise grain as they narrow and continue into the hand. [Li et al., serial forearm dissections, figures 4–7](https://www.research.autodesk.com/app/uploads/2023/03/development-of-an-architecturally.pdf_rectkqyFnxtuJLRzy.pdf#page=6) · [Liu et al., wrist-muscle compartments](https://pubmed.ncbi.nlm.nih.gov/24836406/) · [Johnson and Shrewsbury, pronator quadratus](https://pubmed.ncbi.nlm.nih.gov/1018088/)

The fiber paths are fitted interpretations of the published anatomy on the existing atlas meshes. Local pigmentation, fine striations, normal relief and directional sheen are artist-authored. The region archived from release v18 and the revised v19 region preserve the model's actual rest-pose surfaces. BodyParts3D – The Database Center for Life Science. Z-Anatomy – The libre 3D atlas of anatomy. The adapted models, tissue materials and comparison renders are distributed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
