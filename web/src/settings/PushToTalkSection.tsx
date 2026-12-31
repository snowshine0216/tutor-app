export const PushToTalkSection = ({ checked, onToggle }: { checked: boolean; onToggle: (v: boolean) => void }) => (
  <>
    <h3>按住说话</h3>
    <label className="check-row">
      <input type="checkbox" checked={checked} onChange={(e) => onToggle(e.target.checked)} />
      打开后，在检查作业讲题和拍照读题里按住按钮说话、松开发送，也可以直接打字；关闭后恢复持续收音。
    </label>
  </>
);
