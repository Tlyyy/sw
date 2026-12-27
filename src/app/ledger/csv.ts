import type { AccountId } from "../../domain/types";
import { clock, kinds, statuses } from "./display";
import { movementKind } from "./engine";
import { stockReadings, type Movement, type Observation, type Statement } from "./queries";

export function statementRows(s: Statement) {
  const chosen = s.rows.filter((row) => !s.account || row.id === s.account);
  return [
    [
      "账号",
      "开始日期",
      "结束日期",
      "资源",
      "核算天数",
      s.estimated ? "估算所得" : "实际所得",
      "发生支出",
      "库存净变",
      "待核算支出",
      "核算内支出",
      "净转入",
      "净调增",
      "其中已记收入",
      "普通蛋估价（万）",
    ],
    ...chosen.map(({ id, totals: t }) => [
      id ?? "合计",
      s.from,
      s.end,
      s.resource.title + "（" + s.resource.unit + "）",
      t.days,
      t.income,
      t.expense,
      t.net,
      t.pending,
      t.applied,
      t.transfer,
      t.adjustment,
      t.marked,
      s.estimated ? s.price : null,
    ]),
    [],
    [
      "区间明细",
      "账号",
      "上次盘点",
      "本次盘点",
      "天数",
      "整段所得",
      "库存净变",
      "核算内支出",
      "净转入",
      "净调增",
      "其中已记收入",
    ],
    ...s.intervals.flatMap(({ outside, from, to, days, readings }) =>
      readings.map(({ id, fromAt, toAt, result }) => [
        outside ? "跨期未计入" : "已计入",
        id,
        from.effectiveDate + " " + clock(fromAt),
        to.effectiveDate + " " + clock(toAt),
        days,
        result.income,
        result.net,
        result.applied,
        result.transfer,
        result.adjustment,
        result.marked,
      ]),
    ),
  ];
}

export function movementRows(rows: Movement[]) {
  return [
    [
      "发生日期",
      "时间",
      "账号",
      "类型",
      "银子（万）",
      "普通蛋",
      "专用蛋",
      "内丹碎片",
      "状态",
      "上次盘点日期",
      "核算日期",
      "备注",
      "项目备注",
      "流水编号",
      "关联组",
      "任务编号",
      "对应账号",
    ],
    ...rows.flatMap(({ entry, status, settledFrom, settledOn, peer }) =>
      entry.legs.map((leg) => [
        entry.effectiveDate,
        clock(entry.occurredAt),
        entry.accountId,
        kinds[movementKind(entry, leg)],
        leg.resources.silverWan,
        leg.resources.regularEggs,
        leg.resources.dedicatedEggs,
        leg.resources.innerShards,
        statuses[status],
        settledFrom,
        settledOn,
        entry.note,
        leg.note,
        entry.id,
        entry.groupId,
        entry.taskId,
        peer,
      ]),
    ),
  ];
}

export function stockRows(rows: Observation[], account?: AccountId) {
  return [
    ["盘点日期", "时间", "账号", "银子（万）", "普通蛋", "专用蛋", "内丹碎片"],
    ...rows.flatMap((s) =>
      stockReadings(s, account).map(({ id, balance: b, recordedAt }) => [
        s.effectiveDate,
        clock(recordedAt),
        id,
        b.silverWan,
        b.regularEggs,
        b.dedicatedEggs,
        b.innerShardCount,
      ]),
    ),
  ];
}
