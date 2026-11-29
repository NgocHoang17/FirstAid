"""Backward compatible entry point for the configurable PostgreSQL backup tool."""
from database_backup import cli

if __name__ == '__main__':
    cli()
