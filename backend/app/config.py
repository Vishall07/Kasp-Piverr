from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    database_url: str = "postgresql+asyncpg://kaspa_user:kaspa_password@localhost:5432/kas_piverr"
    kaspa_wrpc_json_url: str = "ws://localhost:18110"
    cors_origins: str = "http://localhost:5173"
    jwt_secret_key: str = "dev-secret-change-me"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60 * 24
    google_client_id: str = ""

    # Multi-provider LLM Market Router keys (optional; falls back to deterministic verifier if unset)
    llm_enabled: bool = True
    openai_api_key: str = ""
    anthropic_api_key: str = ""
    gemini_api_key: str = ""
    deepseek_api_key: str = ""
    mistral_api_key: str = ""
    openrouter_api_key: str = ""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


settings = Settings()
