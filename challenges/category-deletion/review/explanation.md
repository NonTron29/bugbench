## Root Cause

Product.category uses models.CASCADE, so deleting its target removes each associated product.

## Why the Original Code Failed

A category delete cascades to its product rows.

## Debugging Approach

Inspect both tables before and after deleting just one category. Check the affected and unrelated product separately.

## Corrected Implementation

```python
from django.db import models


class Category(models.Model):
    name = models.CharField(max_length=120)


class Product(models.Model):
    name = models.CharField(max_length=120)
    category = models.ForeignKey(Category, null=True, on_delete=models.SET_NULL)
```

## Explanation of the Fix

SET_NULL makes Django unassign products when a category is deleted. The nullable column already permits this. An explicit, transactional unassignment can also protect this endpoint.

## Why the Tests Catch the Bug

- **A product survives category deletion** The product remains in inventory.
- **The old category assignment is cleared** The product has a null category.
- **The requested category is removed** Only the other category remains.
- **Unrelated product assignments survive** The mug retains its Everyday category.
- **An unknown category returns HTTP 404** The endpoint returns HTTP 404.
- **GET does not delete anything** Both categories remain.

## Common Incorrect Solutions

Skipping category deletion keeps products but also leaves the category visible.

## Key Takeaways

Foreign-key deletion policies matters at the API boundary. Check both response status and data when diagnosing the ticket.

## Reflection Question

Why must the category reference be nullable for this policy?

## Further Reading

[Django documentation](https://docs.djangoproject.com/en/5.2/ref/models/fields/#django.db.models.ForeignKey.on_delete)
