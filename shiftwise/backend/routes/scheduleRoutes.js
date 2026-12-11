const router = require("express").Router();
const { body } = require("express-validator");
const validate = require("../middleware/validate");
const { authenticate, authorize } = require("../middleware/auth");
const controller = require("../controllers/scheduleController");

router.use(authenticate, authorize("Admin"));
router.post("/generate",
  [
    body("startDate").isISO8601({ strict: true, strictSeparator: true }),
    body("endDate").isISO8601({ strict: true, strictSeparator: true }),
  ],
  validate,
  controller.generate
);

module.exports = router;
