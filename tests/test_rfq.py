import unittest

from app import run
from rfq import ComparisonInput, SupplierQuote, compare_quotes


class RFQTests(unittest.TestCase):
    def test_compare_quotes_ranks_and_weights(self):
        quotes = [
            SupplierQuote(
                name="A",
                quoted_unit_price=100,
                currency="USD",
                incoterm="DDP",
                moq=100,
                lead_time_days=50,
                quality_score=4.0,
                on_time_score=4.0,
                payment_discount_pct=2,
                payment_days_saved=30,
            ),
            SupplierQuote(
                name="B",
                quoted_unit_price=110,
                currency="USD",
                incoterm="DDP",
                moq=100,
                lead_time_days=30,
                quality_score=4.8,
                on_time_score=4.8,
                payment_discount_pct=0,
                payment_days_saved=0,
            ),
        ]

        config = ComparisonInput(
            required_quantity=100,
            destination="Plant",
            exchange_rates={"USD": 1.0},
            exchange_rate_source="Test",
            exchange_rate_date="2026-01-01",
            volatility_buffer_pct=0,
            scope_additions_per_unit={
                "commissioning": 0,
                "training": 0,
                "extended_warranty": 0,
                "spares": 0,
                "packaging": 0,
            },
            weights={"price": 0.4, "delivery": 0.2, "quality": 0.25, "reliability": 0.15},
            wacc_pct=10,
        )

        result = compare_quotes(quotes, config)
        self.assertEqual(len(result["rows"]), 2)
        self.assertEqual(result["rows"][0]["rank"], 1)

    def test_weight_validation(self):
        quote = SupplierQuote(
            name="A",
            quoted_unit_price=100,
            currency="USD",
            incoterm="DDP",
            moq=100,
            lead_time_days=50,
            quality_score=4.0,
            on_time_score=4.0,
            payment_discount_pct=2,
            payment_days_saved=30,
        )

        bad_config = ComparisonInput(
            required_quantity=100,
            destination="Plant",
            exchange_rates={"USD": 1.0},
            exchange_rate_source="Test",
            exchange_rate_date="2026-01-01",
            volatility_buffer_pct=0,
            scope_additions_per_unit={},
            weights={"price": 0.5, "delivery": 0.2, "quality": 0.25, "reliability": 0.15},
            wacc_pct=10,
        )

        with self.assertRaises(ValueError):
            compare_quotes([quote], bad_config)

    def test_sample_run(self):
        result = run(__import__("pathlib").Path("sample_quotes.json"), __import__("pathlib").Path("sample_scenario.json"))
        self.assertIn("rows", result)
        self.assertEqual(len(result["rows"]), 3)


if __name__ == "__main__":
    unittest.main()
