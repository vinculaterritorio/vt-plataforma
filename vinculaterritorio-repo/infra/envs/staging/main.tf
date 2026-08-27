# Staging — OpenTofu (ADR-009, WP04)
# Producción se declara igual pero sin usuarios reales hasta superar los gates.

terraform {
  required_version = ">= 1.8"
  required_providers {
    google = { source = "hashicorp/google", version = "~> 6.0" }
  }
  backend "gcs" {
    bucket = "vt-tfstate-staging" # creado fuera de este plan, con versionado
    prefix = "staging"
  }
}

provider "google" {
  project = var.project_id
  region  = var.region # Santiago (ADR-009)
}

# Base de datos. Sin IP pública: sólo acceso privado (ADR-043).
resource "google_sql_database_instance" "main" {
  name             = "vt-pg-staging"
  database_version = "POSTGRES_18"
  region           = var.region

  settings {
    tier              = "db-custom-2-7680"
    availability_type = "ZONAL"

    ip_configuration {
      ipv4_enabled    = false
      private_network = var.vpc_id
    }

    # RPO ≤ 15 min exige PITR (VT-SEC-BACK-001).
    backup_configuration {
      enabled                        = true
      point_in_time_recovery_enabled = true
      start_time                     = "04:00"
      transaction_log_retention_days = 7
    }
  }

  deletion_protection = true
}

# Secretos sólo en Secret Manager, nunca en el repositorio (VT-SEC-SECRET-001).
resource "google_secret_manager_secret" "app_db_password" {
  secret_id = "vt-app-runtime-db-password"
  replication { auto {} }
}

# WIF: GitHub Actions se autentica por OIDC, sin claves JSON permanentes (WP05).
resource "google_iam_workload_identity_pool" "github" {
  workload_identity_pool_id = "vt-github-pool"
}

resource "google_iam_workload_identity_pool_provider" "github" {
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "vt-github-provider"

  oidc { issuer_uri = "https://token.actions.githubusercontent.com" }

  attribute_mapping = {
    "google.subject"       = "assertion.sub"
    "attribute.repository" = "assertion.repository"
  }

  # Sólo el repositorio de la organización puede obtener credenciales.
  attribute_condition = "assertion.repository == '${var.github_repository}'"
}
