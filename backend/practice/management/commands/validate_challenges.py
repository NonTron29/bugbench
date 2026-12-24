from django.core.management.base import BaseCommand, CommandError
from django.core.exceptions import ImproperlyConfigured

from practice.challenges import list_challenges
from practice.learning import hint_cards, solution_content
from practice.test_explorer import load_test_explorer


class Command(BaseCommand):
    help = "Validate the catalog, tests, hints and protected solution content."

    def handle(self, *args, **options):
        try:
            for challenge in list_challenges():
                load_test_explorer(challenge)
                hint_cards(challenge)
                solution_content(challenge)
                self.stdout.write(f"Valid: {challenge.manifest['slug']}")
        except ImproperlyConfigured as exc:
            raise CommandError(str(exc)) from exc
