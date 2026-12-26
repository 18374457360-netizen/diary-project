/**
 * page-spread · 双页容器 + 书脊装订线
 *
 * 职责：把一组双页视图（core/render 的 buildSpreadView 产出）摆成
 * 「左页 + 书脊 + 右页」三段，本身不做任何排版计算。
 *
 * 数据来源：父级传入 spread 视图
 *   spread.left / spread.right  单页视图（可能为 null，奇数页末组右位为 null）
 *   spread.pageWidth / pageHeight / spine  页尺寸与书脊
 *
 * 规则 6：无内容不生成页、不占位 —— 右页为 null 时不渲染 page-renderer，
 *        只保留空槽位让版式不塌。
 */

Component({
  properties: {
    /** 一组双页视图（core/render buildSpreadView 的返回值） */
    spread: { type: Object, value: null },
  },

  data: {},
});
