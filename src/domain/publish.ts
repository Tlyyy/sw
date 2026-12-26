export interface PublishOptions {
  mode: "sale" | "record";
  format: "markdown" | "plain";
  title: string;
  intro: string;
  includeStats: boolean;
  includeSkills: boolean;
  includeNotes: boolean;
  allShots: boolean;
}

export const publishDefaults = {
  sale: {
    title: "【出售】账号宠物资产说明",
    intro: "出售账号，下面是按现有截图整理的宠物资产说明。资产以截图和游戏内实际为准，主要展示宠物面板、资质、养成、技能、符、驭和觉醒情况。",
  },
  record: {
    title: "【记录贴】宠物和技能图整理，慢慢补图",
    intro: "开个记录贴，主要发图，顺手记一下整理进度。现在先把宠物面板、技能、符、驭、觉醒这些信息按批次整理出来，后面继续补。",
  },
};
