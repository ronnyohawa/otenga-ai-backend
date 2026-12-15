"""The structure every AI farm report follows (also sent to the model as a JSON schema)."""

from typing import Literal

from pydantic import BaseModel, Field

Status = Literal["good", "watch", "action_needed"]
Topic = Literal["weather", "water", "soil", "crop_health", "pests_diseases", "air_quality", "other"]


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


class FarmReport(BaseModel):
    headline: str = Field(description="One sentence: the most important thing for the farmer right now")
    overall_status: Status
    summary: str = Field(description="3-5 sentence overview of the farm's situation")
    answer: str | None = Field(default=None, description="Direct answer to the farmer's question, if they asked one")
    sections: list[ReportSection]
    actions: list[ReportAction]
    risks: list[ReportRisk]
    data_gaps: list[str] = Field(description="Missing data that would make this analysis better")
    sms_text: str = Field(
        default="",
        description=(
            "The report as a text message for the farmer's phone: at most 300 characters, plain text, "
            "no emoji, no bullet symbols. Lead with the most urgent action and its timing, then the key "
            "reason with one number. Write in the same language as the rest of the report."
        ),
    )
