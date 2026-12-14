"use strict";

/**
 * 名城図鑑：城ごとの3Dパラメータ定義
 *
 * stone: 石垣 { wb:底辺幅, wt:上辺幅, h:高さ, curve:扇の勾配の強さ(1でも裾は開く, 大きいほど武者返し) }
 * tiers: 各重 { w:壁幅, h:壁高, over:屋根の張り出し幅, hafu:破風の並び }
 *   hafu の要素は "chidori"(千鳥破風) | "kara"(唐破風)、または
 *   { type:"chidori"|"kara", sides:"fb"(前後・既定)|"lr"(左右)|"all"(四方), size:大きさの倍率 }
 *   同じ重に複数書くと横に並ぶ。最上重の屋根は入母屋なので、左右（lr）には付けない
 * top:   最上重（balcony=廻縁高欄, w を下の重より大きくすると唐造り）
 * wall:  "white"=白漆喰 / "black"=黒漆・下見板張り（copperWall:true で黒漆塗りの銅板張り）
 * roofColor: 瓦の色（緑は銅瓦）
 * masonry: 石垣の積み方 "nozura"=野面積み / "uchikomi"=打込接 / "kirikomi"=切込接
 * compound: 本丸の構え { size:郭の一辺, moat:"water"|"dry"|null, moatW:堀幅, wallH:外周石垣高, yagura:隅櫓数 }
 * lonlat: 実座標（天下絵図に投影して表示）
 */
const CASTLES = [
  {
    masonry: "nozura", compound: { size: 34, moat: "water", moatW: 5, wallH: 2.0, yagura: 2 },
    id: "kokura", lonlat: [130.874, 33.884], name: "小倉城", kuni: "豊前国", rarity: "R", cost: 30000,
    desc: "最上階が下より張り出す唐造りの天守",
    stone: { wb: 20, wt: 14.5, h: 5.5, curve: 1.1 },
    wall: "white", roofColor: "#3b414c",
    tiers: [
      { w: 12.6, h: 3.1, over: 15.2, hafu: [] },
      { w: 10.7, h: 2.8, over: 13.0, hafu: [] },
      { w: 8.9, h: 2.6, over: 11.0, hafu: [] },
      { w: 7.3, h: 2.4, over: 9.0, hafu: [] },
    ],
    top: { w: 8.4, h: 2.6, over: 10.8, hafu: [], balcony: false },
    shachiScale: 1,
  },
  {
    masonry: "nozura", compound: { size: 24, moat: null, moatW: 0, wallH: 1.6, yagura: 1 },
    id: "inuyama", lonlat: [136.939, 35.388], name: "犬山城", kuni: "尾張国", rarity: "R", cost: 18000,
    desc: "現存最古の天守。木曽川を望む望楼",
    stone: { wb: 15, wt: 11.5, h: 4.2, curve: 1.1 },
    wall: "white", roofColor: "#3f444e",
    tiers: [
      { w: 10.0, h: 3.0, over: 12.4, hafu: [] },
      { w: 8.4, h: 2.7, over: 10.4, hafu: ["chidori"] },
    ],
    top: { w: 5.6, h: 2.3, over: 7.4, hafu: ["kara"], balcony: true },
    shachiScale: 0.85,
  },
  {
    masonry: "uchikomi", compound: { size: 28, moat: "water", moatW: 4.5, wallH: 1.5, yagura: 1 },
    id: "hirosaki", lonlat: [140.464, 40.607], name: "弘前城", kuni: "陸奥国", rarity: "R", cost: 18000,
    desc: "雪国に建つ、白く端正な三重の現存天守",
    stone: { wb: 13, wt: 10.5, h: 3.6, curve: 1.05 },
    wall: "white", roofColor: "#464c58",
    tiers: [
      { w: 9.2, h: 2.9, over: 11.4, hafu: ["chidori"] },
      { w: 7.7, h: 2.6, over: 9.6, hafu: ["chidori"] },
    ],
    top: { w: 6.2, h: 2.4, over: 8.0, hafu: [], balcony: false },
    shachiScale: 0.8,
  },
  {
    masonry: "uchikomi", compound: { size: 28, moat: "water", moatW: 5, wallH: 1.9, yagura: 2 },
    id: "hikone", lonlat: [136.252, 35.276], name: "彦根城", kuni: "近江国", rarity: "R", cost: 22000,
    desc: "破風を幾重にも重ねた華やかな国宝天守",
    stone: { wb: 15, wt: 11.5, h: 4.4, curve: 1.15 },
    wall: "white", roofColor: "#3b414c",
    tiers: [
      { w: 10.2, h: 3.0, over: 12.8, hafu: ["kara"] },
      { w: 8.5, h: 2.7, over: 10.6, hafu: ["chidori", "kara"] },
    ],
    top: { w: 6.6, h: 2.4, over: 8.6, hafu: ["kara"], balcony: false },
    shachiScale: 0.9,
  },
  {
    masonry: "uchikomi", compound: { size: 32, moat: "water", moatW: 5.5, wallH: 2.2, yagura: 2 },
    id: "matsue", lonlat: [133.051, 35.475], name: "松江城", kuni: "出雲国", rarity: "SR", cost: 32000,
    desc: "黒塗りの下見板が渋い、山陰唯一の現存天守",
    stone: { wb: 17, wt: 13, h: 5.0, curve: 1.15 },
    wall: "black", roofColor: "#3b414c",
    tiers: [
      { w: 11.6, h: 3.0, over: 14.0, hafu: [] },
      { w: 9.8, h: 2.8, over: 12.0, hafu: ["chidori"] },
      { w: 8.2, h: 2.6, over: 10.2, hafu: [] },
    ],
    top: { w: 6.6, h: 2.5, over: 8.6, hafu: [], balcony: true },
    shachiScale: 1,
  },
  {
    masonry: "kirikomi", compound: { size: 40, moat: "water", moatW: 8, wallH: 3.2, yagura: 2 },
    id: "osaka", lonlat: [135.526, 34.687], name: "大坂城", kuni: "摂津国", rarity: "SR", cost: 38000,
    desc: "緑の銅瓦と黄金の装飾が輝く太閤の城",
    stone: { wb: 21, wt: 15.5, h: 6.5, curve: 1.25 },
    wall: "black", roofColor: "#4e7d6b",
    tiers: [
      { w: 13.0, h: 3.1, over: 15.8, hafu: ["chidori"] },
      { w: 11.0, h: 2.8, over: 13.4, hafu: ["kara"] },
      { w: 9.2, h: 2.6, over: 11.2, hafu: ["chidori"] },
      { w: 7.6, h: 2.4, over: 9.4, hafu: [] },
    ],
    top: { w: 6.2, h: 2.4, over: 8.2, hafu: ["kara"], balcony: false },
    shachiScale: 1.25,
  },
  {
    masonry: "kirikomi", compound: { size: 40, moat: "water", moatW: 6.5, wallH: 2.8, yagura: 3 },
    id: "nagoya", lonlat: [136.899, 35.185], name: "名古屋城", kuni: "尾張国", rarity: "SR", cost: 38000,
    desc: "金鯱を頂く、徳川の威信を示す大天守",
    stone: { wb: 22, wt: 16.5, h: 6.0, curve: 1.2 },
    wall: "white", roofColor: "#4e7d6b",
    tiers: [
      { w: 14.0, h: 3.2, over: 17.0, hafu: [] },
      { w: 11.8, h: 2.9, over: 14.4, hafu: ["chidori"] },
      { w: 9.8, h: 2.7, over: 12.0, hafu: ["kara"] },
      { w: 8.0, h: 2.5, over: 10.0, hafu: [] },
    ],
    top: { w: 6.6, h: 2.5, over: 8.6, hafu: [], balcony: false },
    shachiScale: 1.6,
  },
  {
    masonry: "nozura", compound: { size: 28, moat: "water", moatW: 6, wallH: 1.5, yagura: 1 },
    id: "matsumoto", lonlat: [137.969, 36.239], name: "松本城", kuni: "信濃国", rarity: "SSR", cost: 42000,
    desc: "漆黒の五重天守。北アルプスを背に立つ烏城",
    stone: { wb: 17, wt: 13.5, h: 4.0, curve: 1.05 },
    wall: "black", roofColor: "#33383f",
    tiers: [
      { w: 12.0, h: 3.0, over: 14.6, hafu: [] },
      { w: 10.2, h: 2.8, over: 12.4, hafu: ["chidori"] },
      { w: 8.6, h: 2.6, over: 10.6, hafu: ["kara"] },
      { w: 7.2, h: 2.4, over: 8.9, hafu: [] },
    ],
    top: { w: 5.9, h: 2.3, over: 7.7, hafu: [], balcony: false },
    annex: { w: 4.6, h: 2.4, over: 6.0, off: 10.5, balcony: true },
    shachiScale: 0.95,
  },
  {
    masonry: "uchikomi", compound: { size: 38, moat: "dry", moatW: 6, wallH: 3.4, yagura: 3 },
    id: "kumamoto", lonlat: [130.706, 32.806], name: "熊本城", kuni: "肥後国", rarity: "SSR", cost: 46000,
    desc: "敵を寄せ付けぬ武者返しの石垣。清正の堅城",
    stone: { wb: 22, wt: 14.5, h: 7.5, curve: 1.6 },
    wall: "black", roofColor: "#33383f",
    tiers: [
      { w: 12.6, h: 3.1, over: 15.4, hafu: ["chidori"] },
      { w: 10.6, h: 2.8, over: 13.0, hafu: [] },
      { w: 8.8, h: 2.6, over: 10.8, hafu: ["chidori"] },
      { w: 7.3, h: 2.4, over: 9.0, hafu: [] },
    ],
    top: { w: 6.0, h: 2.4, over: 7.9, hafu: ["kara"], balcony: false },
    shachiScale: 1.1,
  },
  {
    masonry: "uchikomi", compound: { size: 36, moat: "water", moatW: 5.5, wallH: 2.4, yagura: 3 },
    id: "himeji", lonlat: [134.694, 34.839], name: "姫路城", kuni: "播磨国", rarity: "SSR", cost: 50000,
    desc: "白鷺が羽を広げたような、天下第一の白亜の名城",
    stone: { wb: 19, wt: 14, h: 5.0, curve: 1.2 },
    wall: "white", pureWhite: true, roofColor: "#454b57",
    tiers: [
      { w: 13.2, h: 3.0, over: 16.0, hafu: [{ type: "chidori", sides: "all" }] },
      { w: 11.2, h: 2.8, over: 13.6, hafu: ["kara"] },
      { w: 9.4, h: 2.6, over: 11.6, hafu: ["chidori", "chidori"] },
      { w: 7.8, h: 2.4, over: 9.7, hafu: ["chidori"] },
    ],
    top: { w: 6.4, h: 2.4, over: 8.3, hafu: ["kara"], balcony: false },
    annex: { w: 4.2, h: 2.2, over: 5.6, off: 10.0, balcony: false },
    shachiScale: 1,
  },
  {
    // 現存天守（1749年再建）。外観四重・内部六階の望楼型で、最上階に黒漆の廻縁高欄。
    // 本丸は山上にあり水堀で囲まれていないので moat:null。破風の配り方は推定
    masonry: "nozura", compound: { size: 28, moat: null, moatW: 0, wallH: 2.0, yagura: 2 },
    id: "kochi", lonlat: [133.531, 33.561], name: "高知城", kuni: "土佐国", rarity: "R", cost: 22000,
    desc: "最上階に廻縁を巡らせた四重の望楼。本丸御殿まで残る南海の名城",
    stone: { wb: 15, wt: 12, h: 3.4, curve: 1.1 },
    wall: "white", roofColor: "#41464f",
    tiers: [
      { w: 10.0, h: 2.9, over: 12.4, hafu: [] },
      { w: 8.6, h: 2.7, over: 10.6, hafu: ["chidori"] },
      { w: 7.0, h: 2.5, over: 8.8, hafu: [] },
    ],
    top: { w: 5.4, h: 2.3, over: 7.2, hafu: ["kara"], balcony: true },
    shachiScale: 0.85,
  },
  {
    // 現存天守（1666年頃）。三重三階の層塔型で、白漆喰の総塗籠（pureWhite）。
    // 破風は一重目に千鳥破風2つ・二重目に大きな千鳥破風・最上重に大きな唐破風（紹介記事どおり）。玄関の唐破風は描いていない
    masonry: "uchikomi", compound: { size: 24, moat: null, moatW: 0, wallH: 1.6, yagura: 1 },
    id: "uwajima", lonlat: [132.565, 33.219], name: "宇和島城", kuni: "伊予国", rarity: "R", cost: 18000,
    desc: "白一色に破風を飾った、泰平の世の小さな三重天守",
    stone: { wb: 12, wt: 10.5, h: 2.6, curve: 1.05 },
    wall: "white", pureWhite: true, roofColor: "#454b57",
    tiers: [
      { w: 8.6, h: 2.8, over: 10.8, hafu: ["chidori", "chidori"] },
      { w: 7.2, h: 2.6, over: 9.0, hafu: [{ type: "chidori", size: 1.3 }] },
    ],
    top: { w: 5.8, h: 2.4, over: 7.6, hafu: [{ type: "kara", size: 1.25 }], balcony: false },
    shachiScale: 0.8,
  },
  {
    // 1965年再建・2011年に幕末の姿の赤瓦へ葺き替えた五層の天守。天守台は蒲生氏郷の野面積み。
    // 赤瓦の色味・破風の配り方・各重の寸法は推定
    masonry: "nozura", compound: { size: 36, moat: "water", moatW: 6, wallH: 2.6, yagura: 2 },
    id: "aizu", lonlat: [139.930, 37.488], name: "会津若松城", kuni: "陸奥国", rarity: "SR", cost: 32000,
    desc: "日本でただ一つ、赤瓦をまとう五層の天守。戊辰の籠城に耐えた鶴ヶ城",
    stone: { wb: 20, wt: 14.5, h: 5.5, curve: 1.15 },
    wall: "white", roofColor: "#6e3426",
    tiers: [
      { w: 12.4, h: 3.0, over: 15.0, hafu: [] },
      { w: 10.4, h: 2.8, over: 12.8, hafu: ["chidori"] },
      { w: 8.8, h: 2.6, over: 10.8, hafu: ["kara"] },
      { w: 7.4, h: 2.4, over: 9.0, hafu: ["chidori"] },
    ],
    top: { w: 6.0, h: 2.4, over: 7.8, hafu: [], balcony: false },
    shachiScale: 1,
  },
  {
    // 寛永度天守（1638年完成・明暦の大火 1657年で焼失）を基準にした、今は無き天守。
    // 天守台14m・天守45m（建地割図）の比に合わせて石垣を高くした。千鳥破風12（銅張）の配り方は推定
    masonry: "kirikomi", compound: { size: 42, moat: "water", moatW: 8, wallH: 3.4, yagura: 3 },
    id: "edo", lonlat: [139.753, 35.688], name: "江戸城", kuni: "武蔵国", rarity: "幻", cost: 55000,
    desc: "明暦の大火に消えた幻の天守。黒い銅板の壁に緑青の銅瓦を戴く、日本一の五重",
    stone: { wb: 24, wt: 18, h: 7.0, curve: 1.2 },
    wall: "black", copperWall: true, roofColor: "#5a8a78",
    tiers: [
      { w: 15.0, h: 3.3, over: 18.0, hafu: [{ type: "chidori", sides: "all" }] },
      { w: 12.8, h: 3.0, over: 15.4, hafu: [{ type: "chidori", sides: "all" }] },
      { w: 10.8, h: 2.8, over: 13.0, hafu: [{ type: "chidori", sides: "all" }] },
      { w: 9.0, h: 2.6, over: 11.0, hafu: [] },
    ],
    top: { w: 7.4, h: 2.6, over: 9.4, hafu: [], balcony: false },
    shachiScale: 1.6,
  },
];

const CASTLE_MAP = Object.fromEntries(CASTLES.map((c) => [c.id, c]));

/**
 * 初陣の巡見（はじめの一城）の候補。天守完成まで 30〜50時間に収まる城だけにする。
 * 4城から等しい確率で引く
 */
const FIRST_CASTLES = ["kokura", "inuyama", "hirosaki", "hikone"];

/**
 * ガチャの排出率。上から順に抽選する。
 * 幻＝今は無き天守。SSR とは別の枠で、R から 1% を回した（SR・SSR の率は変えていない）
 */
const GACHA_RATES = { "幻": 0.01, SSR: 0.06, SR: 0.24, R: 0.69 };

const RARITY_LABEL = { R: "名城", SR: "大名城", SSR: "天下の名城", "幻": "失われし天守" };
const RARITY_COLOR = { R: "#32485e", SR: "#a63c2e", SSR: "#9c7c34", "幻": "#2a2622" };
