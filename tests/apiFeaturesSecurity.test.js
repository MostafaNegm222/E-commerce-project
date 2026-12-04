const ApiFeatures = require("../utils/ApiFeatures");

function fakeQuery() {
  const calls = [];
  const q = { calls };
  ["find", "sort", "select", "skip", "limit"].forEach((m) => {
    q[m] = (arg) => (calls.push([m, arg]), q);
  });
  return q;
}
const last = (q, name) => q.calls.filter((c) => c[0] === name).pop()[1];

describe("ApiFeatures hardening", () => {
  test("drops unknown operators and $-keys", () => {
    const q = fakeQuery();
    new ApiFeatures(q, { price: { ne: "1", gte: "5" }, $where: "1", name: { regex: ".*" } }).filter();
    expect(last(q, "find")).toEqual({ price: { $gte: "5" } });
  });

  test("client cannot filter on isDeleted or password fields", () => {
    const q = fakeQuery();
    new ApiFeatures(q, { isDeleted: "true", password: "x", brand: "acme" }).filter();
    expect(last(q, "find")).toEqual({ brand: "acme" });
  });

  test("blockedFields option stops a client overriding the scoped user", () => {
    const q = fakeQuery();
    new ApiFeatures(q, { user: "someoneElse", status: "paid" }, { blockedFields: ["user"] }).filter();
    expect(last(q, "find")).toEqual({ status: "paid" });
  });

  test("search escapes regex characters and ignores non-strings", () => {
    const q = fakeQuery();
    new ApiFeatures(q, { search: "(a+)+$" }).search();
    expect(last(q, "find").$or[0].name.$regex).toBe("^\\(a\\+\\)\\+\\$");
    const q2 = fakeQuery();
    new ApiFeatures(q2, { search: { $ne: "" } }).search();
    expect(q2.calls).toHaveLength(0);
  });

  test("pagination clamps page and limit", () => {
    const q = fakeQuery();
    new ApiFeatures(q, { page: "-3", limit: "100000" }).pagination();
    expect(last(q, "skip")).toBe(0);
    expect(last(q, "limit")).toBe(100);
  });

  test("fields cannot select blocked fields or use exclusion", () => {
    const q = fakeQuery();
    new ApiFeatures(q, { fields: "name,password,-price,confirmOTP" }).fields();
    expect(last(q, "select")).toBe("name");
    const q2 = fakeQuery();
    new ApiFeatures(q2, { fields: "password" }).fields();
    expect(last(q2, "select")).toBe("-__v");
  });
});
