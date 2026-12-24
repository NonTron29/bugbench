# Curriculum Docker validation

110 required behavioral tests across 20 exercises. The table records passing test counts from independent Docker runs. Every incorrect variant failed its suite. Each private personal-test example exercised one assertion-based regression.

| Exercise | Starter | Reference | Incorrect | Personal regression |
| --- | --- | --- | --- | --- |
| public-feed | 1/3 | 3/3 | 1/3 | Assertion failure → pass |
| missing-book | 2/4 | 4/4 | 1/4 | Assertion failure → pass |
| product-search | 3/4 | 4/4 | 1/4 | Assertion failure → pass |
| profile-update | 3/4 | 4/4 | 3/4 | Assertion failure → pass |
| article-routing | 2/4 | 4/4 | 2/4 | Assertion failure → pass |
| event-ordering | 3/4 | 4/4 | 3/4 | Assertion failure → pass |
| quantity-validation | 3/5 | 5/5 | 4/5 | Assertion failure → pass |
| partial-update | 3/5 | 5/5 | 3/5 | Assertion failure → pass |
| product-filtering | 5/6 | 6/6 | 5/6 | Assertion failure → pass |
| product-pagination | 3/6 | 6/6 | 3/6 | Assertion failure → pass |
| order-total | 3/6 | 6/6 | 4/6 | Assertion failure → pass |
| response-status | 2/5 | 5/5 | 2/5 | Assertion failure → pass |
| order-queries | 4/6 | 6/6 | 2/6 | Assertion failure → pass |
| duplicate-products | 5/6 | 6/6 | 5/6 | Assertion failure → pass |
| sales-dashboard | 2/6 | 6/6 | 4/6 | Assertion failure → pass |
| category-deletion | 4/6 | 6/6 | 4/6 | Assertion failure → pass |
| customer-history | 5/6 | 6/6 | 4/6 | Assertion failure → pass |
| checkout-transaction | 3/8 | 8/8 | 6/8 | Assertion failure → pass |
| discount-redemption | 5/8 | 8/8 | 7/8 | Assertion failure → pass |
| inventory-cancellation | 6/8 | 8/8 | 5/8 | Assertion failure → pass |
