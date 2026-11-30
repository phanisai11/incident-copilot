variable "region" { default = "us-east-1" }
variable "name" { default = "incident-copilot" }
variable "api_image" { description = "ECR image URI for api (tagged)" }
variable "web_image" { description = "ECR image URI for web (tagged)" }
variable "bootstrap_admin_key" {
  description = "Admin API key; empty = generated on first boot (check logs)"
  default = ""
  sensitive = true
}
variable "llm_provider" { default = "" }
variable "anthropic_api_key" { default = "" sensitive = true }
variable "openai_api_key" { default = "" sensitive = true }
variable "openrouter_api_key" { default = "" sensitive = true }
variable "desired_count" { default = 1 }
variable "vpc_id" {}
variable "public_subnets" { type = list(string) }
variable "private_subnets" { type = list(string) }
