# 크리스마스 소원 트리 그림 프롬프트 (제미나이용, v2)

그림체: **영화 같은 실사풍 매트 페인팅 + 캐주얼 5%**
사진처럼 사실적인 빛과 재질을 쓰되, 모양과 색을 아주 살짝 부드럽고 친근하게 다듬은 정도입니다.

## 저장할 폴더
```
C:\Users\USER\Documents\Ullimgames_Homepage\play\christmas-zone\art\raw\
```
- 아래 표의 **파일 이름 그대로** 저장하세요. 확장자는 .png와 .jpg 모두 됩니다.
- 다 넣으셨으면 "그림 넣었어"라고만 말씀해 주세요. 배경 제거, 자르기, 고르기, 용량 줄이기는 제가 합니다.

| 순서 | 파일 이름 | 내용 | 배경 |
|---|---|---|---|
| 1 | `bg-wide.png` | PC용 배경 (가로) | 그림 전체 |
| 2 | `bg-tall.png` | 모바일용 배경 (세로) | 그림 전체 |
| 3 | `tree.png` | 크리스마스 트리 | 마젠타 단색 |
| 4 | `props-sheet.png` | 썰매, 스노볼, 선물 2종 (2×2 격자) | 마젠타 단색 |
| 5 | `art-sheet.png` | 카드 그림 16개 (4×4 격자, 8개만 골라 씀) | 마젠타 단색 |
| 6 | `paper-sheet.png` | 카드 배경 종이 6개 (3×2 격자) | 흰색 |
| 7 | `seal-sheet.png` | 실링 왁스 16개 (4×4 격자, 6개만 골라 씀) | 마젠타 단색 |
| 8 | `bg-wide-depth.png` | 1번 배경의 깊이 지도 (입체 효과용) | 흑백 |
| 9 | `bg-tall-depth.png` | 2번 배경의 깊이 지도 (입체 효과용) | 흑백 |

## 진행 방법
1. 제미나이 **한 채팅방에서 1번부터 순서대로** 만드세요. 같은 방이어야 그림체가 통일됩니다.
2. 2번부터는 **1번 결과 이미지를 함께 첨부**하고 프롬프트를 붙여 넣으세요. 8번과 9번은 각각 1번, 2번 이미지를 첨부합니다.
3. 받을 때는 **원본 크기로 다운로드**하세요. 미리보기 화면을 캡처하면 화질이 떨어집니다.
4. 마음에 안 들면 같은 방에서 아래의 "수정용" 문장을 보내세요. 처음부터 다시 만드는 것보다 그림체가 덜 흔들립니다.

**마젠타 단색 배경**(진한 분홍, #FF00FF)은 제가 그 색만 지워서 투명하게 만들기 위한 것입니다.

**자주 생기는 문제와 해결 문장**
- 회색 체크무늬(가짜 투명 배경)가 나오면:
  `Replace the background with a flat solid pure magenta #FF00FF. No checkerboard, no gradient, no shadow on the background.`
- 그림 안에 글자나 서명이 생기면:
  `Remove all text, letters, numbers and signatures. Keep everything else exactly the same.`
- 너무 동화나 만화 같으면:
  `Keep the composition. Make it more photographic and realistic: real materials, realistic light falloff, less cartoon outline.`
- 너무 딱딱하고 어두우면:
  `Keep the composition. Make it slightly warmer and friendlier, a touch softer shapes, brighter warm lights.`
- 오른쪽 아래에 제미나이 표시가 들어가 있어도 그대로 저장하세요. 제가 지우거나 잘라 냅니다.

---

## 공통 그림체
모든 프롬프트 맨 앞에 이미 넣어 두었습니다. 따로 붙일 필요는 없습니다.

```
STYLE: cinematic semi-realistic digital matte painting for a premium web experience. Photographic lighting and physically believable materials (wet cobblestone, snow, wood, glass, brass), soft volumetric haze, gentle film-like depth of field. Deep blue-hour sky against warm amber and golden market lights with soft bloom. Add only a very light touch of stylization, about 5 percent: slightly softened shapes, slightly cleaner and warmer colors, a friendly inviting mood, but it must still read as realistic, not cartoon, not storybook, not anime. No text, no letters, no logos, no signatures, no watermark.
```

---

## 1. PC 배경 — `bg-wide.png`
```
STYLE: cinematic semi-realistic digital matte painting for a premium web experience. Photographic lighting and physically believable materials (wet cobblestone, snow, wood, glass, brass), soft volumetric haze, gentle film-like depth of field. Deep blue-hour sky against warm amber and golden market lights with soft bloom. Add only a very light touch of stylization, about 5 percent: slightly softened shapes, slightly cleaner and warmer colors, a friendly inviting mood, but it must still read as realistic, not cartoon, not storybook, not anime. No text, no letters, no logos, no signatures, no watermark.

SCENE: A European old-town Christmas market square at blue hour, just after sunset, light snowfall.
- Left and right edges: rows of wooden market chalets with snowy peaked roofs, warm string lights along the eaves, glowing stall counters, steam rising from a mulled-wine stall, small hanging lanterns.
- Behind them: half-timbered townhouses with softly lit windows and a distant gothic church spire, slightly hazy with distance.
- Overhead: garlands of warm bulbs strung across the square, partly out of focus.
- A few small distant people as soft silhouettes near the stalls only, no visible faces.

COMPOSITION (very important, the page places its own objects on top):
- The upper 45 percent is open deep-blue evening sky with faint stars and soft clouds, calm and low in detail. Falling wish cards will float there.
- The center-right of the square, around 60 percent from the left edge, is an EMPTY open area of snowy cobblestone. Do NOT paint a large Christmas tree or any big object there; a separate tree will be placed on top.
- The bottom 18 percent is a calm snowy cobblestone foreground with gentle reflections, no objects, no people.
- Clear depth layers: dark detailed foreground edges, mid-ground stalls, hazy background town.

CAMERA: eye level, 35mm lens, slight wide-angle, horizon at about 55 percent from the top.
Aspect ratio 16:9. Highest resolution available.
```
수정용
```
Keep everything the same. Make the center-right plaza area emptier and slightly darker so a separate tree can stand there.
```
```
Keep everything the same. Make the upper half of the sky calmer, smoother and less detailed.
```

## 2. 모바일 배경 — `bg-tall.png` (1번 이미지 첨부)
```
STYLE: same cinematic semi-realistic matte painting style, palette, lighting and level of realism as the attached image, with the same very light 5 percent stylization. No text, no logos, no signatures, no watermark.

Repaint the same Christmas market square as a tall vertical composition for a phone screen.
- The upper 50 percent is open deep-blue evening sky with faint stars and a few warm out-of-focus bulb garlands near the top, calm and low in detail.
- Market chalets with warm string lights on the far left and far right edges, smaller and partly cropped by the frame.
- The bottom-center is an EMPTY snowy cobblestone plaza where a separate large tree will be placed. Do NOT paint a big tree there.
- The bottom 15 percent is a calm snowy foreground with gentle reflections, no objects, no people.
CAMERA: eye level, 28mm lens.
Aspect ratio 9:16. Highest resolution available.
```

## 3. 트리 — `tree.png` (1번 이미지 첨부)
```
STYLE: same cinematic semi-realistic matte painting style and lighting as the attached image, with the same very light 5 percent stylization. No text, no logos, no signatures, no watermark.

A single tall, majestic Christmas fir tree for a European town square, seen from the front at eye level, the full tree visible from the star on top to the base.
- Dense realistic fir branches with a light dusting of snow.
- Hundreds of warm white and amber fairy lights with soft bloom, gold and deep-red glass baubles with real reflections, a few small cream paper wish cards tied with thin red ribbon.
- A large glowing golden star at the very top center.
- The base wrapped in a woven wicker skirt with a little snow.
- Lit as if standing in the attached scene: warm light from its own bulbs, cool blue rim light from the evening sky.

Isolated on a flat, solid, pure magenta background (#FF00FF). No ground, no snow pile around it, no cast shadow on the background, no other objects. Keep a small even margin around the tree.
Aspect ratio 3:4. Highest resolution available.
```

## 4. 소품 4개 — `props-sheet.png` (1번 이미지 첨부)
```
STYLE: same cinematic semi-realistic matte painting style and lighting as the attached image, with the same very light 5 percent stylization. No text, no logos, no signatures, no watermark.

A sheet of 4 separate objects arranged in a clean 2 by 2 grid, each object centered in its own quarter with wide empty space between them, none touching or overlapping:
- Top-left: Santa Claus in a red velvet coat riding a small carved wooden sleigh loaded with wrapped gifts, pulled by two reindeer, flying to the RIGHT, seen from the side, with a faint trail of golden sparkles behind. Charming and warm, realistic textures, friendly but not cartoonish.
- Top-right: a glass snow globe on a carved dark-wood base with a thin brass band; inside, a tiny snowy Christmas market with two glowing chalets and a small lit tree, floating snowflakes, realistic glass reflections and a warm inner glow. Front view.
- Bottom-left: a small wrapped gift box in deep red paper with a subtle gold pattern, wide gold satin ribbon and a big bow, a little snow on the lid, three-quarter view.
- Bottom-right: a small wrapped gift box in forest green paper with a cream ribbon and bow, a little snow on the lid, three-quarter view.

Flat, solid, pure magenta background (#FF00FF) everywhere around the objects. No ground, no shadows on the background, no frames, no grid lines.
Aspect ratio 1:1. Highest resolution available.
```

## 5. 카드 그림 16개 — `art-sheet.png` (1번 이미지 첨부)
```
STYLE: same cinematic semi-realistic matte painting style and lighting as the attached image, with the same very light 5 percent stylization. Small detailed vignette objects, realistic materials, warm light. No text, no logos, no signatures, no watermark.

A sheet of 16 separate small vignette objects for Christmas wish cards, arranged in a clean grid of 4 columns and 4 rows. Each object is centered in its own cell, all at a similar size, with wide empty space between them, none touching or overlapping:
Row 1: a gingerbread house with icing and candy; a steaming glass mug of mulled wine with an orange slice and cinnamon stick; a wooden nutcracker soldier; a small glowing carousel.
Row 2: a brass lantern with a lit candle inside; a pine wreath with a red velvet bow and berries; a snowman with a knitted scarf; a young reindeer lying in the snow.
Row 3: a stack of three wrapped gifts; a red glass bauble with a gold cap; a pair of knitted mittens; a cup of hot chocolate with marshmallows.
Row 4: a small decorated fir tree in a pot; a bundle of cinnamon sticks and star anise with a ribbon; a vintage sled with a scarf on it; a candle with a sprig of holly.
Each object stands alone with no background scene, no ground and no cast shadow.
Flat, solid, pure magenta background (#FF00FF) everywhere around the objects. No grid lines, no frames.
Aspect ratio 1:1. Highest resolution available.
```

## 6. 카드 배경 종이 6개 — `paper-sheet.png` (1번 이미지 첨부)
```
STYLE: same palette and realistic material rendering as the attached image, with the same very light 5 percent stylization. No text, no letters, no logos, no signatures, no watermark.

A sheet of 6 separate Christmas card background papers, arranged in a grid of 3 columns and 2 rows. Each paper is a tall portrait rectangle with a 3:4 ratio, filling its rectangle edge to edge, separated from the others by wide gutters of pure white:
1. warm kraft paper with faint printed snowflakes and real paper fibers
2. deep red velvet with a subtle embossed gold damask pattern
3. midnight-blue paper with tiny gold-foil stars and a soft glow
4. forest-green and cream tartan wool with real woven texture
5. cream cotton watercolor paper with a thin holly-and-berry border
6. dark walnut wood grain with soft out-of-focus golden bokeh
Keep the lower half of each paper calm and low in contrast so handwritten text stays readable. Even, flat lighting on all six, viewed straight on, no perspective, no shadows.
Background around the papers is flat pure white (#FFFFFF).
Aspect ratio 3:2. Highest resolution available.
```

## 7. 실링 왁스 16개 — `seal-sheet.png` (1번 이미지 첨부)
```
STYLE: realistic product-photo rendering with the same warm lighting as the attached image, with the same very light 5 percent stylization. No text, no letters, no logos, no signatures, no watermark.

A sheet of 16 separate wax seal stamps seen from directly above, arranged in a clean grid of 4 columns and 4 rows, all the same size, each centered in its own cell with wide empty space between them, none touching. Each is a round glossy wax seal with irregular melted edges and a crisp embossed symbol, with realistic specular highlights:
Row 1 (deep red wax): star, snowflake, pine tree, heart.
Row 2 (gold wax): star, snowflake, crescent moon, bell.
Row 3 (forest green wax): holly leaf, pine tree, star, reindeer head.
Row 4: midnight blue wax with a crescent moon; burgundy wax with a heart; ivory white wax with a holly leaf; copper wax with a snowflake.
Flat, solid, pure magenta background (#FF00FF) everywhere around the seals. No shadows on the background, no grid lines.
Aspect ratio 1:1. Highest resolution available.
```

## 8. PC 배경 깊이 지도 — `bg-wide-depth.png` (1번 이미지 첨부)
마우스를 움직이면 화면이 공간처럼 살짝 움직이는 입체 효과에 쓰는 보조 그림입니다. 사람에게 보이는 그림이 아니라 흑백 지도입니다.
```
Create a grayscale depth map of the attached image.
Exact same framing, size and composition as the attached image, pixel-aligned.
Pure white = closest to the camera, pure black = farthest (sky). Smooth gradients, clean object edges, no texture, no color, no text, no noise.
The snowy foreground is the brightest, the market stalls are light gray, the townhouses are mid gray, the church spire is dark gray, the sky is black.
Aspect ratio 16:9.
```

## 9. 모바일 배경 깊이 지도 — `bg-tall-depth.png` (2번 이미지 첨부)
```
Create a grayscale depth map of the attached image.
Exact same framing, size and composition as the attached image, pixel-aligned.
Pure white = closest to the camera, pure black = farthest (sky). Smooth gradients, clean object edges, no texture, no color, no text, no noise.
Aspect ratio 9:16.
```

## 10. 광장 대형 트리 — `tree-giant.png` (PC 배경 `bg-wide.png` 첨부)
노점 사이 길 안쪽에 세울 큰 트리입니다. 화분이나 바구니 없이 광장 바닥에 바로 서 있는 모습이어야 합니다.
```
STYLE: cinematic semi-realistic matte painting, exactly the same painting style, colour palette and evening lighting as the attached image, with only a very light 5 percent stylization (slightly simplified shapes, soft painterly edges). Not cartoon, not storybook, not 3D render, not a photo. No text, no letters, no logos, no signatures, no watermark.

One single giant European town-square Christmas tree, the kind put up in the main square of a Christmas market: a tall, slender, full Nordmann fir about 20 metres high, its lower branches wide and sweeping, narrowing evenly to a sharp tip.
Decorated with thousands of warm white fairy lights wrapped all around, plus large gold and deep red baubles and a few gold ribbons, spaced evenly. A large glowing gold star on the very top.
The tree stands directly on the ground, with NO pot, NO basket, NO stand visible: the trunk base is hidden by a low ring of snow piled around it and a short dark wooden fence (knee-high) circling the base.
Seen from the street at standing eye level, from a distance, as if it stood 60 metres away in the attached square: the camera looks very slightly up at it, the same perspective as the attached image.
Lighting: cool blue evening ambient light on the needles, warm golden glow from its own lights, a soft cool rim light on the edges from the foggy air behind it. A light dusting of snow on the outer branches.
The whole tree fully in frame including the star and the snow at the base, centered, with empty margin on all sides.
Flat, solid, pure magenta background (#FF00FF) everywhere around the tree. No ground plane, no shadow on the background, no glow or haze on the background, no other objects.
Aspect ratio 9:16. Highest resolution available.
```
**잘 안 나올 때 덧붙일 문장**
- 화분이나 받침이 그려지면: `There must be no pot, no basket, no tree stand. Only snow and a low wooden fence at the base.`
- 너무 장난감 같으면: `Make it feel huge and real, like the tree in a real city square, with realistic needle detail.`
- 배경이 분홍색 한 가지가 아니면: `The background must be one flat pure magenta colour #FF00FF, nothing else.`

## 11. 빗자루 — `broom.png` (PC 배경 `bg-wide.png` 첨부)
거리 한쪽 노점에 기대어 세워 두는 빗자루입니다. 누르면 바닥의 카드를 쓸어 모읍니다.
```
STYLE: cinematic semi-realistic matte painting, exactly the same painting style, colour palette and evening lighting as the attached image, with only a very light 5 percent stylization. Not cartoon, not 3D render, not a photo. No text, no logos, no watermark.

One single old-fashioned European street broom (a besom): a long slightly crooked wooden handle and a thick bundle of dry twigs tied with twine, a little snow on the twigs. Standing upright, very slightly tilted, as if leaning on a wall, seen at standing eye level in three-quarter view.
Warm light from a market stall on one side, cool blue evening light on the other.
The whole broom fully in frame, centered, with empty margin on all sides.
Flat, solid, pure magenta background (#FF00FF) everywhere around it. No shadow on the background, no wall, no ground, no other objects.
Aspect ratio 9:16. Highest resolution available.
```

## 12. 청소부 4동작 — `sweeper-sheet.png` (PC 배경 `bg-wide.png` 첨부)
카드가 많이 쌓이면 나와서 거리를 쓸고 가는 청소부입니다. 같은 사람 4동작을 한 장에 2×2로 그립니다.
```
STYLE: cinematic semi-realistic matte painting, exactly the same painting style, colour palette and evening lighting as the attached image, with only a very light 5 percent stylization (slightly rounder, friendlier proportions). Not cartoon, not 3D render, not a photo. No text, no logos, no watermark.

A sheet of 4 poses of the SAME character, arranged in a clean grid of 2 columns and 2 rows, all the same size and scale, each centered in its own cell with wide empty space between them, none touching:
An old European street sweeper at a Christmas market: a kind older man with a grey moustache, a dark green wool coat, a red knitted scarf, a flat cap with a little snow on it, brown boots, holding a long twig broom (besom).
Every pose: full body, walking toward the RIGHT side of the image, seen in three-quarter view from standing eye level.
Top left: walking, left foot forward, broom held low.
Top right: walking, right foot forward, broom held low.
Bottom left: sweeping, broom pushed forward to the right along the ground.
Bottom right: sweeping, broom pulled back, body leaning slightly.
Same character, same clothes, same colours and same size in all 4 poses.
Flat, solid, pure magenta background (#FF00FF) everywhere around him. No ground, no shadow on the background, no grid lines.
Aspect ratio 1:1. Highest resolution available.
```

## 13. 캐롤 (가사 없음) — 제미나이 음악 만들기
곡 자체는 저작권이 끝난 옛 캐롤 멜로디만 씁니다. 파일은 `play/christmas-zone/audio/`에 넣습니다.
- `carol-jingle-bells.mp3`
```
An instrumental Christmas track, no vocals, no singing, no lyrics. A warm cozy jazz arrangement of the traditional public-domain melody "Jingle Bells". Celesta and soft piano lead, upright bass, brushed drums, light sleigh bells. Relaxed swing, about 100 BPM. Feels like an evening Christmas market in Europe. Gentle start, ends softly so it can loop.
```
- `carol-silent-night.mp3`
```
An instrumental Christmas track, no vocals, no singing, no lyrics. A gentle arrangement of the traditional public-domain melody "Silent Night". Music box and warm string quartet, a little harp, soft and slow, about 70 BPM. Calm snowy night, peaceful and heartwarming. Ends softly so it can loop.
```
- `carol-deck-the-halls.mp3`
```
An instrumental Christmas track, no vocals, no singing, no lyrics. A playful orchestral arrangement of the traditional public-domain melody "Deck the Halls". Pizzicato strings, glockenspiel, woodwinds, light hand bells, cheerful and bright, about 115 BPM. Festive Christmas market mood. Ends softly so it can loop.
```
