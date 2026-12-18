import assert from "node:assert/strict";
import { editorRows, changeCsv, itemCell, inventoryChanges, reconcile, example, rowLimit, validItem } from "../src/reconcile.ts";
assert.ok(validItem("米".repeat(42) + "ab"));
assert.ok(!validItem("米".repeat(43)));
assert.ok(validItem("📦".repeat(32)));
assert.ok(!validItem("📦".repeat(32) + "a"));
const result = reconcile(example);
assert.equal(result.balanced, false);
assert.equal(result.rows[0]?.difference, -1);
assert.equal(
  reconcile({
    expected: [
      { item: "a", quantity: 1 },
      { item: "a", quantity: 2 },
    ],
    received: [{ item: "a", quantity: 3 }],
  }).balanced,
  true,
);
assert.throws(() =>
  reconcile({ expected: [{ item: "a", quantity: -1 }], received: [] }),
);
assert.throws(() => reconcile({ expected: [], received: [] }));
assert.throws(() =>
  reconcile({ expected: [{ item: "a", quantity: Infinity }], received: [] }),
);
assert.throws(() =>
  reconcile({
    expected: [{ item: "a".repeat(129), quantity: 1 }],
    received: [],
  }),
);
assert.equal(
  reconcile({
    expected: [{ item: "a", quantity: 0 }],
    received: [{ item: "<script>", quantity: 3 }],
  }).rows.length,
  2,
);
const manyItems = Array.from({ length: 500 }, (_, index) => `item-${String(index).padStart(3, "0")}`);
const manyRows = {
  expected: manyItems.flatMap((item) => [{ item, quantity: rowLimit }, { item, quantity: 2 }]),
  received: [...manyItems].reverse().map((item) => ({ item, quantity: 3 })),
};
assert.deepEqual(editorRows(manyRows), manyItems.flatMap((item) => [
  { item, expected: rowLimit, received: 3 },
  { item, expected: 2, received: 0 },
]));
console.log(
  "PASS: reconciliation, duplicate totals, literal item names and invalid inputs",
);

{
  const row = (item:string, quantity:number) => ({item, quantity});
  const previous = reconcile({expected:[row('A',1),row('A',2),row('B',0)],received:[row('A',3)]});
  const current = reconcile({expected:[row('A',4),row('C',0)],received:[row('A',4)]});
  assert.deepEqual(inventoryChanges(previous, previous), []);
  const changes = inventoryChanges(previous, current);
  assert.deepEqual(changes.map(change => change.item), ['A','B','C']);
  assert.equal(changes[0].before?.expected, 3);
  assert.equal(changes[0].after?.received, 4);
  assert.equal(changes[1].after, null);
  assert.equal(changes[2].before, null);
  assert.ok(changeCsv(changes).includes('"B",移除,0,,0,\r\n"C",新增,,0,,0\r\n'));
  assert.equal(itemCell(' =1,"a"'), "\"' =1,\"\"a\"\"\"");
}

import { alignedOutput, compareOutput, searchChanges, nextHit, changeReport, lineIndex, findChange, hitPosition } from "../src/output.ts";
assert.deepEqual(compareOutput("甲\r\n乙", "甲\n乙"), []);
assert.deepEqual(compareOutput("甲\n乙", "甲\n新增\n乙"), [{number:2, before:undefined, after:"新增"}]);
assert.deepEqual(compareOutput("abc\n", "abc"), [{number:2, before:"", after:undefined}]);
assert.deepEqual(compareOutput("a\ncopy\nx", "b\ncopy\ny").map(d=>d.number), [1,3]);
assert.equal(compareOutput("a ", "a").length, 1);

const mixed = alignedOutput("A\nB\nC\nD\nE\nF", "A\n新增\nB\nC\nD\n改动\nF");
assert.deepEqual(mixed.lines, [
  {number:2,before:undefined,after:"新增"},
  {number:6,before:"E",after:"改动"},
]);
assert.equal(mixed.added,1);
assert.equal(mixed.removed,0);
assert.deepEqual(mixed.rows[5],{left:4,right:5});
assert.equal(alignedOutput(mixed.b.join("\n"),mixed.a.join("\n")).removed,1);

const originalLog = Array.from({length:6000}, (_,i) => "run "+(i+1));
const editedLog = originalLog.slice();
editedLog[4900] = "failed";
editedLog.splice(100,0,...Array.from({length:300},(_,i)=>"task "+i));
const logDiff = alignedOutput(originalLog.join("\n"), editedLog.join("\n"));
assert.equal(logDiff.lines.length,301);
assert.deepEqual(logDiff.groups,[0,300]);
assert.equal(logDiff.added,300);
assert.deepEqual(logDiff.rows[5200],{left:4900,right:5200});
assert.equal(alignedOutput(editedLog.join("\n"),originalLog.join("\n")).removed,300);
const inserted = "repeat\n".repeat(30);
assert.equal(compareOutput("anchor\nwas", inserted+"anchor\nnow").length, 31);
for (const [a,b] of [
  ["start\n"+inserted+"end", "other\n"+inserted+"fin"],
  ["\n".repeat(65536),"\n".repeat(65535)],
  [originalLog.join("\n"), editedLog.join("\n")],
  ["A\nB\n"+inserted+"C\nD", "B\nA\n"+inserted+"D\nC"],
]) {
  const diff = alignedOutput(a,b);
  for (const [key,source] of [["left",a],["right",b]] as const) {
    assert.deepEqual(diff.rows.flatMap(row=>row[key]===undefined?[]:[row[key]]),source.split("\n").map((_,i)=>i));
  }
}

const logs = alignedOutput("unchanged ERROR\nold ErrOr\nmatch\nclear\nremoved [.*]", "unchanged ERROR\nnew\nmatch\nERROR\nremoved");
assert.deepEqual(searchChanges(logs.lines,"error"), [0,1]);
assert.deepEqual(searchChanges(logs.lines,"error","before"), [0]);
assert.deepEqual(searchChanges(logs.lines,"error","after"), [1]);
assert.deepEqual(searchChanges(logs.lines,"[.*]","after"), []);
assert.deepEqual(searchChanges(alignedOutput("same", "x\nsame").lines,"x","before"), []);
assert.deepEqual(searchChanges(logs.lines,"[.*]"), [2]);
assert.deepEqual(searchChanges(logs.lines,""), []);
assert.deepEqual(searchChanges(alignedOutput("a\nb", "a\nx\nb").lines,"x"),[0]);
assert.equal(nextHit([2,9,22],8,1),9);
assert.equal(nextHit([2,9,22],2,-1),22);
assert.equal(nextHit([2,9,22],22,1),2);
assert.equal(nextHit([],8,1),undefined);

assert.deepEqual(changeReport(logs, [1]), [
  { before: { line: 4, text: "clear" }, after: { line: 4, text: "ERROR" } }
]);
const blankInsertion = alignedOutput("a\nb", "a\n\nb");
assert.deepEqual(changeReport(blankInsertion), [{ before: null, after: { line: 2, text: "" } }]);
assert.deepEqual(changeReport(blankInsertion, []), []);
assert.deepEqual(changeReport(alignedOutput("x\na","a")), [{ before: { line: 1, text: "x" }, after: null }]);
assert.equal(hitPosition([2,9,22],9),2);
assert.equal(hitPosition([2,9,22],7),0);
assert.equal(hitPosition([],0),0);

const shifted = alignedOutput("a\nb\nc", "new\na\nb\nchanged");
assert.deepEqual(lineIndex(shifted), [{before:null,after:1},{before:3,after:4}]);
assert.deepEqual(lineIndex(shifted, [1]), [{before:3,after:4}]);
assert.deepEqual(lineIndex(shifted, []), []);
assert.deepEqual(lineIndex(alignedOutput("x\ny","y")), [{before:1,after:null}]);
assert.equal(findChange(shifted, 'right', 1), 0);
assert.equal(findChange(shifted, 'left', 3), 1);
assert.equal(findChange(shifted, 'right', 4), 1);
for (const n of [0,1,3.5,NaN,4]) assert.equal(findChange(shifted, 'left', n), -1);

assert.equal(findChange(shifted, 'right', 2, true), 1);
assert.equal(findChange(shifted, 'left', 1, true), 1);
assert.equal(findChange(shifted, 'right', 2), -1);
assert.equal(findChange(shifted, 'right', 0, true), -1);
assert.equal(findChange(alignedOutput("a","a"), 'left', 1, true), -1);
assert.equal(findChange(alignedOutput("a","a\nb"), 'left', 1, true), -1);
