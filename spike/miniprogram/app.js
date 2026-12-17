App({
  onLaunch() {
    this.globalData = {
      // Spike 阶段把结论汇总到这里，自动化脚本通过页面 data 读取
      report: null,
    };
  },
  globalData: {},
});
