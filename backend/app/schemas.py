from typing import Literal
from pydantic import BaseModel, Field

DietType = Literal["veg", "jain", "eggetarian", "nonveg"]


class EvalProfile(BaseModel):
    diet: DietType = "veg"
    allergens: list[str] = Field(default_factory=list, max_length=30)
    city: str = Field(min_length=1, max_length=64)
    budget: int = Field(default=500, ge=1, le=100000)


class SearchInput(BaseModel):
    query: str = Field(default="", max_length=120)
    cuisine: str | None = Field(default=None, max_length=64)
    veg: bool | None = None
    max_price: int | None = Field(default=None, ge=1, le=100000)
    min_rating: float = Field(default=0, ge=0, le=5)
    max_eta: int | None = Field(default=None, ge=1, le=240)
    spice_min: int | None = Field(default=None, ge=1, le=5)


class GetMenuInput(BaseModel):
    restaurant_id: str = Field(min_length=1, max_length=64)


class AddInput(BaseModel):
    dish_id: str = Field(min_length=1, max_length=64)
    quantity: int = Field(default=1, ge=1, le=20)


class UpdateCartItemInput(BaseModel):
    quantity: int = Field(ge=0, le=20)


class RemoveCartItemInput(BaseModel):
    dish_id: str = Field(min_length=1, max_length=64)


class PreviewInput(BaseModel):
    confirm_high_value: bool = False


class PlaceInput(BaseModel):
    confirmation_id: str = Field(min_length=1, max_length=128)


class OrderIdInput(BaseModel):
    order_id: str = Field(min_length=1, max_length=128)


class RegisterInput(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=8, max_length=256)
    city: str = Field(default="Bengaluru", min_length=1, max_length=64)
    address: str = Field(default="", max_length=256)
    diet: DietType = "veg"
    allergens: list[str] = Field(default_factory=list, max_length=30)
    budget: int = Field(default=500, ge=1, le=100000)


class LoginInput(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=256)


class HistoryTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=2000)


class GenieMessageInput(BaseModel):
    message: str = Field(default="", max_length=2000)
    confirmation_id: str | None = Field(default=None, max_length=128)
    confirm_high_value: bool = False
    history: list[HistoryTurn] = Field(default_factory=list, max_length=20)
