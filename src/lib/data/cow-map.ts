// Best Beef cut map geometry
// The picture is our own engraved steer (cream line art on a transparent background), exported at
// 2000 x 1332 px. All coordinates below are in a 1420 x 946 space with the same aspect ratio, so
// the badge and tap-target sizes in cut-map-svg.tsx keep their meaning (they are tuned for 1420 units).
// Render an SVG with viewBox="0 0 1420 946" over the image: every region polygon clipped to
// COW_SILHOUETTE, badges at badge.x / badge.y.
// The silhouette is traced from the engraving's outline. It includes the tail (it touches the
// thigh), so the rump, round and hind shank polygons stop at the line of the buttock themselves.
// Elsewhere the region polygons are drawn generously on purpose; the silhouette clip gives the clean edge.
// Display names come from messages/*.json (key: cutMap.parts.<id>), not from nameEn.

export const CUT_MAP_IMAGE = { src: "/images/cut-map/steer-engraving-2000.webp", width: 1420, height: 946 } as const;

export const COW_SILHOUETTE =
  "206,41 224,41 238,46 261,50 274,56 281,62 285,68 285,85 290,88 299,81 308,77 321,74 342,74 351,76 356,80 358,84 358,96 402,94 425,96 449,101 496,114 579,116 663,131 700,136 785,143 849,143 948,134 1026,130 1112,118 1133,118 1169,121 1239,121 1269,124 1273,129 1283,133 1294,133 1319,158 1335,181 1348,212 1355,243 1359,279 1360,311 1360,358 1356,420 1356,474 1360,502 1366,528 1366,544 1373,574 1370,641 1366,641 1366,657 1360,658 1362,688 1356,688 1356,694 1339,694 1338,692 1334,692 1328,681 1324,667 1324,644 1326,629 1317,590 1316,560 1326,509 1330,481 1329,402 1328,402 1318,445 1292,512 1285,538 1286,558 1292,580 1316,627 1316,648 1310,682 1307,736 1308,811 1310,826 1313,836 1313,856 1310,858 1301,858 1296,863 1295,866 1296,896 1289,906 1278,912 1259,912 1259,894 1261,890 1265,889 1266,887 1265,886 1245,880 1230,880 1230,863 1239,850 1243,838 1247,791 1244,744 1240,724 1231,702 1212,662 1208,655 1206,658 1188,700 1161,777 1150,814 1146,844 1143,847 1130,847 1127,850 1125,872 1117,882 1103,888 1082,888 1082,870 1085,868 1085,860 1086,860 1081,857 1064,856 1064,838 1079,821 1087,797 1103,765 1116,718 1118,687 1111,643 1093,602 1075,540 1064,522 1035,535 997,556 957,572 923,588 904,594 878,595 864,592 842,584 795,580 727,570 696,571 635,582 631,641 633,684 627,708 626,726 635,782 641,806 641,826 641,834 638,838 628,838 629,866 620,878 610,883 593,885 565,885 552,881 548,896 536,909 520,913 501,913 501,896 515,894 516,882 507,878 485,877 485,860 498,846 501,841 504,819 514,786 514,755 512,743 498,702 496,687 495,650 488,615 467,613 452,609 416,588 401,574 382,542 360,519 353,510 345,489 329,429 319,410 305,390 285,370 265,345 256,341 219,342 194,334 160,332 140,325 119,333 96,332 84,329 76,324 68,317 60,315 52,305 48,284 48,264 54,254 74,237 108,188 114,177 115,146 105,141 95,128 89,116 89,99 100,92 109,90 131,90 147,96 155,96 147,91 121,81 112,74 110,73 110,56 129,56 143,60 172,64 179,59 186,58 190,53 206,53";

export type CowPartId =
  | "neck" | "chuck" | "rib" | "loin" | "rump" | "round"
  | "brisket" | "plate" | "flank" | "fore-shank" | "hind-shank";

/** One region of the steer as drawn. Every region is drawn, with or without cuts. */
export type CowRegion = {
  id: CowPartId;
  nameEn: string;
  badge: { x: number; y: number };
  polygon: string;
};

/**
 * A part that has at least one cut: selectable on the map, with a badge, a chip and its number
 * (1..n in map order, counted by getCowMap from the cuts, so a part without cuts leaves no gap).
 */
export type CowPartGeometry = CowRegion & { number: number };

/** A region without cuts (today: fore shank): drawn on the steer only, not selectable, no badge. */
export type CowEmptyRegion = Pick<CowRegion, "id" | "polygon">;

// Map order: the order of the badges and chips. Neighbouring regions share their edge points
// exactly, so no gap or overlap shows between them.
export const COW_PARTS: CowRegion[] = [
  { id: "neck", nameEn: "Neck", badge: { x: 368, y: 285 }, polygon: "262,330 318,160 368,96 372,40 440,40 425,445 330,435" },
  { id: "chuck", nameEn: "Chuck", badge: { x: 548, y: 290 }, polygon: "440,40 665,40 665,410 625,470 640,560 590,560 520,540 425,445" },
  { id: "rib", nameEn: "Rib", badge: { x: 775, y: 265 }, polygon: "665,40 885,40 885,395 665,410" },
  { id: "loin", nameEn: "Loin", badge: { x: 1000, y: 255 }, polygon: "885,40 1115,40 1115,385 885,395" },
  { id: "rump", nameEn: "Rump", badge: { x: 1210, y: 240 }, polygon: "1115,40 1270,40 1268,150 1305,225 1322,300 1115,385" },
  { id: "round", nameEn: "Round", badge: { x: 1205, y: 470 }, polygon: "1115,385 1322,300 1329,402 1318,445 1292,512 1285,538 1286,558 1292,580 1316,627 1316,648 1312,695 1118,695 1111,643 1093,602 1075,540 1064,522 1090,450" },
  { id: "brisket", nameEn: "Brisket", badge: { x: 448, y: 522 }, polygon: "330,435 425,445 520,540 590,560 490,612 300,660" },
  { id: "plate", nameEn: "Plate", badge: { x: 770, y: 495 }, polygon: "665,410 885,395 885,660 670,660 670,600 650,595 640,560 625,470" },
  { id: "flank", nameEn: "Flank", badge: { x: 985, y: 470 }, polygon: "885,395 1115,385 1090,450 1064,522 1035,620 885,660" },
  { id: "fore-shank", nameEn: "Fore shank", badge: { x: 562, y: 712 }, polygon: "490,612 590,560 640,560 650,595 670,600 670,815 460,815 460,640" },
  { id: "hind-shank", nameEn: "Hind shank", badge: { x: 1268, y: 770 }, polygon: "1118,695 1312,695 1322,845 1040,845 1080,760" },
];
