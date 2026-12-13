const router = require("express").Router();
const { body } = require("express-validator");
const validate = require("../middleware/validate");
const { authenticate, authorize } = require("../middleware/auth");
const controller = require("../controllers/employeeAssistantController");

router.use(authenticate, authorize("Employee"));
router.post("/work",
  [body("question").trim().isLength({ min: 1, max: 1000 })],
  validate,
  controller.work
);
router.post("/leave-suggestions",
  [
    body("leaveType").isIn(["Annual leave", "Sick leave", "Personal", "Unpaid"]),
    body("daysRequested").isInt({ min: 1, max: 14 }).toInt(),
  ],
  validate,
  controller.leaveSuggestions
);

module.exports = router;
