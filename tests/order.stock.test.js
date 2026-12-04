jest.mock("stripe", () => () => ({}));
jest.mock("../Features/products/product.model");
jest.mock("../Features/cart/cart.model");
jest.mock("../Features/order/order.model");
jest.mock("../Features/users/users.model");

const Product = require("../Features/products/product.model");
const OrderService = require("../Features/order/order.service");

describe("OrderService.reserveStock", () => {
  beforeEach(() => jest.clearAllMocks());

  test("takes stock with a conditional update", async () => {
    Product.updateOne.mockResolvedValue({ modifiedCount: 1 });
    await OrderService.reserveStock([{ product: "p1", quantity: 2 }]);
    expect(Product.updateOne).toHaveBeenCalledWith(
      { _id: "p1", stock: { $gte: 2 } },
      { $inc: { stock: -2, sold: 2 } },
    );
  });

  test("rejects and puts back earlier items when one is short", async () => {
    Product.updateOne
      .mockResolvedValueOnce({ modifiedCount: 1 })
      .mockResolvedValueOnce({ modifiedCount: 0 })
      .mockResolvedValue({ modifiedCount: 1 });
    await expect(
      OrderService.reserveStock([{ product: "p1", quantity: 1 }, { product: "p2", quantity: 5 }]),
    ).rejects.toThrow("out of stock");
    expect(Product.updateOne).toHaveBeenLastCalledWith(
      { _id: "p1" },
      { $inc: { stock: 1, sold: -1 } },
    );
  });
});
