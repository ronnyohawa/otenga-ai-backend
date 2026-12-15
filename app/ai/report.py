"""The structure every AI farm report follows (also sent to the model as a JSON schema)."""

from typing import Literal

from pydantic import BaseModel, Field

Status = Literal["good", "watch", "action_needed"]
Topic = Literal["weather", "water", "soil", "crop_health", "pests_diseases", "climate_outlook", "crop_planning",
                "air_quality", "other"]


class ReportSection(BaseModel):
    topic: Topic
    title: str = Field(description="Short heading, e.g. 'Soil is getting dry'")
    status: Status
    findings: str = Field(description="2-4 sentences in plain language with the key numbers")
    image_refs: list[int] = Field(default_factory=list, description="Numbers of the images this section is based on")


class ReportAction(BaseModel):
    priority: Literal["high", "medium", "low"]
    action: str = Field(description="One concrete thing the farmer should do")
    when: str = Field(description="When to do it, e.g. 'today', 'before Friday', 'next 2 weeks'")
    why: str = Field(description="One sentence explaining why, citing the data")


class ReportRisk(BaseModel):
    risk: str
    likelihood: Literal["low", "medium", "high"]
    timeframe: str


class DiseaseAlert(BaseModel):
    name: str = Field(description="Disease or pest name")
    crop: str
    risk: Literal["low", "medium", "high"]
    when: str = Field(description="When conditions are favourable, e.g. '17-21 December'")
    advice: str = Field(description="What to do now, in one or two sentences")


class CropRecommendation(BaseModel):
    crop: str
    suitability: Literal["very suitable", "suitable", "marginal", "not suitable"]
    when_to_plant: str = Field(description="Best planting time, or 'any time' / 'long-term investment' for perennials")
    why: str = Field(description="One sentence with the deciding numbers (soil pH, rain, temperature)")


class FarmReport(BaseModel):
    headline: str = Field(description="One sentence: the most important thing for the farmer right now")
    overall_status: Status
    summary: str = Field(description="3-5 sentence overview of the farm's situation")
    answer: str | None = Field(default=None, description="Direct answer to the farmer's question, if they asked one")
    sections: list[ReportSection]
    actions: list[ReportAction]
    risks: list[ReportRisk]
    outlook: str = Field(
        default="",
        description="2-4 sentences on the season ahead (seasonal forecast) and the long-term climate trend and "
                    "projection, and what they mean for this farm",
    )
    disease_alerts: list[DiseaseAlert] = Field(
        default_factory=list, description="Diseases and pests with medium or high predicted risk, most serious first")
    crop_recommendations: list[CropRecommendation] = Field(
        default_factory=list, description="Up to 5 crops to consider next season, best first, from the crop suitability results")
    data_gaps: list[str] = Field(description="Missing data that would make this analysis better")
    sms_text: str = Field(
        default="",
        description=(
            "The report as a text message for the farmer's phone: at most 300 characters, plain text, "
            "no emoji, no bullet symbols. Lead with the most urgent action and its timing, then the key "
            "reason with one number. Write in the same language as the rest of the report."
        ),
    )
