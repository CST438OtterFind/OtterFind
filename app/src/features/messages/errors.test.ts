import { ApiError } from "@/lib/api";
import { errorText } from "./errors";

describe("errorText", () => {
  it("shows the API's own message", () => {
    expect(errorText(new ApiError("Can't reach the server.", null), "Fallback")).toBe("Can't reach the server.");
  });

  it("uses the fallback for any other error", () => {
    expect(errorText(new Error("TypeError: undefined"), "Fallback")).toBe("Fallback");
  });
});
