import { describe, it, expect } from "vitest";
import { keywordClassify } from "../classifier.js";
import { detectEmergencyType } from "../src/utils/emergencyHelplines.js";

describe("Smart Rule Engine & Emergency Detection", () => {
  it("rates dead animal in hostel food as HOSTEL + Critical", () => {
    const res = keywordClassify("A dead mouse was found inside the hostel mess food");
    expect(res.category).toBe("HOSTEL");
    expect(res.severity).toBe("Critical");
  });

  it("handles Hinglish campus slang accurately", () => {
    const food = keywordClassify("Hostel ke khane me mara hua chuha mila hai");
    expect(food.category).toBe("HOSTEL");
    expect(food.severity).toBe("Critical");

    const water = keywordClassify("Hostel me paani nahi aa raha hai");
    expect(water.category).toBe("MAINTENANCE");
    expect(water.severity).toBe("High");
  });

  it("respects multi-word negations without false Critical alarms", () => {
    const res = keywordClassify(
      "There is no fire or emergency, just a minor request to clean dust"
    );
    expect(res.severity).toBe("Low");
    expect(detectEmergencyType("There is no fire or emergency")).toBeNull();
  });

  it("disambiguates IT queries inside hostel using weighted scoring", () => {
    const res = keywordClassify("Wi-Fi router in Girls Hostel B is down since yesterday");
    expect(res.category).toBe("IT");
    expect(res.severity).toBe("High");
  });

  it("detects MEDICAL, FIRE, and POLICE emergency types and routes medical/disciplinary queries", () => {
    const med = keywordClassify("Student fainted and bleeding in hostel, need emergency medical ambulance");
    expect(med.category).toBe("MEDICAL");
    expect(med.severity).toBe("Critical");
    expect(med.emergencyType).toBe("MEDICAL");

    const disc = keywordClassify("Ragging and assault near gate, call police");
    expect(disc.category).toBe("DISCIPLINARY");
    expect(disc.severity).toBe("Critical");
    expect(disc.emergencyType).toBe("POLICE");

    expect(detectEmergencyType("Smoke and fire in electrical room")).toBe("FIRE");
    expect(detectEmergencyType("My bone got broken after falling on stairs")).toBe("MEDICAL");
    const brokenBone = keywordClassify("My bone got broken in hostel");
    expect(brokenBone.category).toBe("MEDICAL");
    expect(brokenBone.severity).toBe("Critical");
  });

  it("routes diversified IT (docs/portal), EXAM (academic/teachers), HOSTEL, and MAINTENANCE keywords", () => {
    expect(keywordClassify("Outlook 2FA OTP login error on ERP portal").category).toBe("IT");
    expect(keywordClassify("Roll number not assigned and document submission error on college portal").category).toBe("IT");
    expect(keywordClassify("Need marksheet revaluation and teacher internal marks update").category).toBe("EXAM");
    expect(keywordClassify("Outpass gate pass and bedbug issue in hostel").category).toBe("HOSTEL");
    expect(keywordClassify("Geyser MCB tripping and washroom drain cleaning repair").category).toBe("MAINTENANCE");
    expect(keywordClassify("Fallen tree branch and broken bench carpentry in garden").category).toBe("MAINTENANCE");
    expect(keywordClassify("Hostel me dost behosh ho gaya hai aur haddi toot gayi").category).toBe("MEDICAL");
    expect(keywordClassify("Senior ne marpeet aur dhamki di hai, laptop chori ho gaya").category).toBe("DISCIPLINARY");
    expect(detectEmergencyType("Haddi toot gayi aur khoon beh raha hai")).toBe("MEDICAL");
    expect(detectEmergencyType("Senior marpeet aur dhamki de raha hai")).toBe("POLICE");
  });
});